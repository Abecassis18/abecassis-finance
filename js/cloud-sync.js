// =====================================
// ABECASSIS FINANCE — SINCRONIZAÇÃO SUPABASE
// Usa apenas a sessão autenticada e as políticas RLS.
// Nunca colocar a chave service_role neste ficheiro.
// =====================================

(() => {
    const supabase = window.supabaseClient;
    if (!supabase) {
        console.error("Cliente Supabase indisponível. Verifica a ordem dos scripts.");
        return;
    }

    let userIdAtual = null;
    let temporizadorSync = null;
    let sincronizacaoEmCurso = Promise.resolve();
    let dadosCarregadosDaNuvem = false;
    let carregamentoContaEmCurso = null;

    // Estado global explícito: o dashboard só deve considerar a nuvem pronta
    // depois de a sessão e os três conjuntos de dados terem sido recuperados.
    window.abecassisCloudReady = false;

    window.guardarOrcamentosLazerNuvem = async function(orcamentos) {
        const { error } = await supabase.auth.updateUser({
            data: { abecassis_orcamentos_lazer: orcamentos }
        });
        if (error) console.error("Erro ao guardar limites de lazer na nuvem:", error);
    };

    window.guardarSaldoInicialNuvem = async function(valor) {
        const { error } = await supabase.auth.updateUser({
            data: { abecassis_saldo_inicial: Number(valor) }
        });
        if (error) {
            console.error("Erro ao guardar saldo inicial na nuvem:", error);
            return false;
        }
        return true;
    };

    function gerarIdSeguro() {
        if (window.crypto && typeof window.crypto.randomUUID === "function") {
            return window.crypto.randomUUID();
        }
        return `mov-${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
    }

    // Corrige registos antigos sem ID (ou com ID repetido) antes do primeiro upsert.
    // Só altera o identificador do movimento; todos os restantes campos são preservados.
    function normalizarIdsMovimentos(lista) {
        const idsVistos = new Set();
        let alterados = 0;

        lista.forEach(movimento => {
            const idAtual = movimento?.id == null ? "" : String(movimento.id).trim();
            if (!idAtual || idAtual === "undefined" || idAtual === "null" || idsVistos.has(idAtual)) {
                let novoId = gerarIdSeguro();
                while (idsVistos.has(novoId)) novoId = gerarIdSeguro();
                movimento.id = novoId;
                idsVistos.add(novoId);
                alterados++;
            } else {
                idsVistos.add(idAtual);
                // Uniformiza IDs válidos como texto, conforme o tipo da coluna no Supabase.
                movimento.id = idAtual;
            }
        });

        if (alterados) {
            localStorage.setItem("abecassisMovimentos", JSON.stringify(lista));
            console.info(`Abecassis Finance: ${alterados} movimento(s) receberam um ID único.`);
        }
        return alterados;
    }

    function mesclarPorId(dadosLocais, dadosRemotos) {
        const mapa = new Map();
        (dadosRemotos || []).forEach(item => mapa.set(String(item.id), item));
        // Os dados locais prevalecem em caso de mesmo ID durante a primeira reconciliação,
        // para não perder alterações ainda não sincronizadas deste navegador.
        (dadosLocais || []).forEach(item => mapa.set(String(item.id), item));
        return [...mapa.values()];
    }

    function mesclarCategorias(locais, remotas) {
        const mapa = new Map();
        (remotas || []).forEach(item => mapa.set(`${item.nome}::${item.tipo}`, item));
        (locais || []).forEach(item => mapa.set(`${item.nome}::${item.tipo}`, item));
        const resultado = [...mapa.values()].map(item => ({ nome: item.nome, tipo: item.tipo }));
        return resultado.length ? resultado : [...categoriasPadrao];
    }

    function chaveSincronizacaoConcluida() {
        return `abecassisCloudSyncConcluida_${userIdAtual}`;
    }

    // Guarda uma cópia de segurança silenciosa no próprio navegador.
    // O início de sessão/sincronização nunca deve iniciar um download automático.
    function criarBackupLocal() {
        const backup = {
            exportadoEm: new Date().toISOString(),
            movimentos: JSON.parse(localStorage.getItem("abecassisMovimentos") || "[]"),
            investimentos: JSON.parse(localStorage.getItem("abecassisInvestimentos") || "[]"),
            categorias: JSON.parse(localStorage.getItem("abecassisCategorias") || "[]"),
            orcamentosLazer: JSON.parse(localStorage.getItem("abecassisOrcamentosLazer") || "{}")
        };
        localStorage.setItem("abecassisBackupAutomatico", JSON.stringify(backup));
        console.info("Cópia de segurança local actualizada (sem descarregar ficheiros).");
    }

    function mapearMovimentoDaNuvem(row) {
        return {
            id: row.id,
            tipo: row.tipo,
            descricao: row.descricao,
            categoria: row.categoria,
            valor: Number(row.valor),
            data: row.data,
            investimentoId: row.investimento_id || null
        };
    }

    function mapearInvestimentoDaNuvem(row) {
        return {
            id: row.id,
            nome: row.nome,
            plataforma: row.plataforma,
            tipo: row.tipo,
            capital: Number(row.capital),
            dataEntrada: row.data_entrada,
            vencimento: row.vencimento || "",
            rentabilidade: Number(row.rentabilidade),
            rendimentosRecebidos: Number(row.rendimentos_recebidos),
            capitalDevolvido: Number(row.capital_devolvido),
            estado: "Ativo",
            movimentoCapitalRegistado: true
        };
    }

    function mapearMovimentoParaNuvem(item) {
        return {
            id: String(item.id),
            user_id: userIdAtual,
            tipo: item.tipo,
            descricao: item.descricao,
            categoria: item.categoria,
            valor: Number(item.valor),
            data: item.data,
            investimento_id: item.investimentoId || null
        };
    }

    function mapearInvestimentoParaNuvem(item) {
        return {
            id: String(item.id),
            user_id: userIdAtual,
            nome: item.nome,
            plataforma: item.plataforma,
            tipo: item.tipo,
            capital: Number(item.capital),
            data_entrada: item.dataEntrada,
            vencimento: item.vencimento || null,
            rentabilidade: Number(item.rentabilidade || 0),
            rendimentos_recebidos: Number(item.rendimentosRecebidos || 0),
            capital_devolvido: Number(item.capitalDevolvido || 0)
        };
    }

    async function obterDadosNuvem() {
        const [mov, inv, cat] = await Promise.all([
            supabase.from("movimentos").select("*").eq("user_id", userIdAtual),
            supabase.from("investimentos").select("*").eq("user_id", userIdAtual),
            supabase.from("categorias").select("*").eq("user_id", userIdAtual)
        ]);
        const erro = mov.error || inv.error || cat.error;
        if (erro) throw erro;
        return {
            movimentos: mov.data || [],
            investimentos: inv.data || [],
            categorias: cat.data || []
        };
    }

    async function sincronizarCategorias() {
        const rows = categorias.map(item => ({
            user_id: userIdAtual,
            nome: item.nome,
            tipo: item.tipo
        }));
        if (rows.length) {
            const { error } = await supabase.from("categorias")
                .upsert(rows, { onConflict: "user_id,nome,tipo" });
            if (error) throw error;
        }

        const { data: remotas, error: erroLeitura } = await supabase
            .from("categorias").select("id,nome,tipo").eq("user_id", userIdAtual);
        if (erroLeitura) throw erroLeitura;
        const nomesLocais = new Set(categorias.map(c => `${c.nome}::${c.tipo}`));
        const idsRemover = (remotas || [])
            .filter(c => !nomesLocais.has(`${c.nome}::${c.tipo}`))
            .map(c => c.id);
        for (const id of idsRemover) {
            const { error } = await supabase.from("categorias")
                .delete().eq("user_id", userIdAtual).eq("id", id);
            if (error) throw error;
        }
    }

    async function sincronizarInvestimentosSemEliminar() {
        const rows = investimentos.map(mapearInvestimentoParaNuvem);
        if (rows.length) {
            const { error } = await supabase.from("investimentos")
                .upsert(rows, { onConflict: "id,user_id" });
            if (error) throw error;
        }
    }

    async function sincronizarMovimentos() {
        const rows = movimentos.map(mapearMovimentoParaNuvem);
        if (rows.length) {
            const { error } = await supabase.from("movimentos")
                .upsert(rows, { onConflict: "id,user_id" });
            if (error) throw error;
        }
        const { data: remotos, error: erroLeitura } = await supabase
            .from("movimentos").select("id").eq("user_id", userIdAtual);
        if (erroLeitura) throw erroLeitura;
        const idsLocais = new Set(movimentos.map(m => String(m.id)));
        const idsRemover = (remotos || [])
            .filter(r => !idsLocais.has(String(r.id))).map(r => r.id);
        for (const id of idsRemover) {
            const { error } = await supabase.from("movimentos")
                .delete().eq("user_id", userIdAtual).eq("id", id);
            if (error) throw error;
        }
    }

    async function eliminarInvestimentosRemovidos() {
        const { data: remotos, error: erroLeitura } = await supabase
            .from("investimentos").select("id").eq("user_id", userIdAtual);
        if (erroLeitura) throw erroLeitura;
        const idsLocais = new Set(investimentos.map(i => String(i.id)));
        const idsRemover = (remotos || [])
            .filter(r => !idsLocais.has(String(r.id))).map(r => r.id);
        for (const id of idsRemover) {
            const { error } = await supabase.from("investimentos")
                .delete().eq("user_id", userIdAtual).eq("id", id);
            if (error) throw error;
        }
    }

    async function sincronizarTudo() {
        if (!userIdAtual || !dadosCarregadosDaNuvem) return;
        await sincronizarCategorias();
        // Primeiro garantir que investimentos novos existem para satisfazer referências.
        await sincronizarInvestimentosSemEliminar();
        // Depois apagar movimentos removidos (incluindo os ligados a investimentos).
        await sincronizarMovimentos();
        // Só no fim apagar investimentos que já não têm movimentos associados.
        await eliminarInvestimentosRemovidos();
        localStorage.setItem(chaveSincronizacaoConcluida(), "true");
        console.info("Abecassis Finance: sincronização concluída com o Supabase.");
    }

    window.agendarSincronizacaoNuvem = function() {
        if (!userIdAtual || !dadosCarregadosDaNuvem) return;
        clearTimeout(temporizadorSync);
        temporizadorSync = setTimeout(() => {
            sincronizacaoEmCurso = sincronizacaoEmCurso
                .then(sincronizarTudo)
                .catch(erro => {
                    console.error("Erro ao sincronizar com Supabase:", erro);
                    alert("Não foi possível sincronizar os dados com a nuvem. Os dados continuam guardados neste navegador. Verifica a ligação e tenta novamente.");
                });
        }, 500);
    };

    async function carregarConta(user) {
        if (!user?.id) return;
        if (user.id === userIdAtual && dadosCarregadosDaNuvem) return;
        if (carregamentoContaEmCurso) return carregamentoContaEmCurso;

        userIdAtual = user.id;
        window.abecassisOrcamentosNuvem = user.user_metadata?.abecassis_orcamentos_lazer || {};
        const saldoNuvem = user.user_metadata?.abecassis_saldo_inicial;
        const saldoConta = (saldoNuvem !== undefined && saldoNuvem !== null && Number.isFinite(Number(saldoNuvem)))
            ? Number(saldoNuvem) : 1000;
        window.definirSaldoInicialLocal?.(saldoConta);
        dadosCarregadosDaNuvem = false;
        window.abecassisCloudReady = false;

        carregamentoContaEmCurso = (async () => {
        try {
            const nuvem = await obterDadosNuvem();
            const temDadosFinanceirosNuvem = nuvem.movimentos.length || nuvem.investimentos.length;
            const movimentosLocais = JSON.parse(localStorage.getItem("abecassisMovimentos") || "[]");
            const investimentosLocais = JSON.parse(localStorage.getItem("abecassisInvestimentos") || "[]");
            const categoriasLocais = JSON.parse(localStorage.getItem("abecassisCategorias") || "[]");
            const temDadosLocais = movimentosLocais.length || investimentosLocais.length;
            const sincronizacaoAnteriorConcluida =
                localStorage.getItem(chaveSincronizacaoConcluida()) === "true";

            // Corrige os movimentos locais antigos antes de qualquer upsert.
            normalizarIdsMovimentos(movimentosLocais);

            if (!temDadosFinanceirosNuvem && temDadosLocais) {
                const importar = confirm(
                    `A base de dados na nuvem ainda está vazia. Encontrei ${movimentosLocais.length} movimentos e ${investimentosLocais.length} investimentos guardados neste navegador.\n\nQueres guardar uma cópia de segurança neste navegador e importar estes dados para o Supabase?`
                );
                if (importar) {
                    criarBackupLocal();
                    movimentos = movimentosLocais;
                    investimentos = investimentosLocais;
                    categorias = Array.isArray(categoriasLocais) && categoriasLocais.length
                        ? categoriasLocais : [...categoriasPadrao];
                } else {
                    alert("Vamos manter os dados locais sem os enviar para a nuvem nesta sessão. Quando quiseres, poderemos fazer a importação.");
                    movimentos = movimentosLocais;
                    investimentos = investimentosLocais;
                    categorias = Array.isArray(categoriasLocais) && categoriasLocais.length
                        ? categoriasLocais : [...categoriasPadrao];
                    window.inicializarAppComDados();
                    return;
                }
            } else if (sincronizacaoAnteriorConcluida) {
                // Depois de uma sincronização integral bem-sucedida, a nuvem é a fonte principal.
                if (temDadosLocais) criarBackupLocal();
                movimentos = nuvem.movimentos.map(mapearMovimentoDaNuvem);
                investimentos = nuvem.investimentos.map(mapearInvestimentoDaNuvem);
                categorias = nuvem.categorias.map(c => ({ nome: c.nome, tipo: c.tipo }));
            } else if (temDadosLocais && temDadosFinanceirosNuvem) {
                // Primeira reconciliação: pode existir uma sincronização parcial anterior.
                // Faz união dos dados locais e remotos para não descartar movimentos ainda não enviados.
                criarBackupLocal();
                const movimentosRemotos = nuvem.movimentos.map(mapearMovimentoDaNuvem);
                const investimentosRemotos = nuvem.investimentos.map(mapearInvestimentoDaNuvem);
                movimentos = mesclarPorId(movimentosLocais, movimentosRemotos);
                investimentos = mesclarPorId(investimentosLocais, investimentosRemotos);
                categorias = mesclarCategorias(
                    Array.isArray(categoriasLocais) ? categoriasLocais : [],
                    nuvem.categorias
                );
            } else if (temDadosFinanceirosNuvem) {
                movimentos = nuvem.movimentos.map(mapearMovimentoDaNuvem);
                investimentos = nuvem.investimentos.map(mapearInvestimentoDaNuvem);
                categorias = nuvem.categorias.map(c => ({ nome: c.nome, tipo: c.tipo }));
            } else {
                movimentos = [];
                investimentos = [];
                categorias = Array.isArray(categoriasLocais) && categoriasLocais.length
                    ? categoriasLocais : [...categoriasPadrao];
            }

            // Verificação final: nunca enviar IDs vazios ou repetidos para a tabela movimentos.
            normalizarIdsMovimentos(movimentos);

            // Persistir imediatamente a cópia recuperada da nuvem antes de redesenhar o ecrã.
            // Assim, um erro visual posterior não deixa o navegador com listas vazias.
            localStorage.setItem("abecassisMovimentos", JSON.stringify(movimentos));
            localStorage.setItem("abecassisInvestimentos", JSON.stringify(investimentos));
            localStorage.setItem("abecassisCategorias", JSON.stringify(categorias));
            localStorage.setItem("abecassisOrcamentosLazer", JSON.stringify(
                window.abecassisOrcamentosNuvem || {}
            ));

            if (saldoNuvem === undefined || saldoNuvem === null) {
                const { error: erroSaldoInicial } = await supabase.auth.updateUser({
                    data: { abecassis_saldo_inicial: saldoConta }
                });
                if (erroSaldoInicial) console.warn("Não foi possível inicializar o saldo inicial na nuvem:", erroSaldoInicial);
            }
            dadosCarregadosDaNuvem = true;
            window.abecassisCloudReady = true;
            window.inicializarAppComDados();
            window.agendarSincronizacaoNuvem();
        } catch (erro) {
            console.error("Erro ao carregar dados do Supabase:", erro);
            userIdAtual = null;
            dadosCarregadosDaNuvem = false;
            window.abecassisCloudReady = false;
            alert("Não foi possível carregar os dados da nuvem. Os dados remotos não foram alterados. Verifica a ligação e as políticas RLS no Supabase.");
        } finally {
            carregamentoContaEmCurso = null;
        }
        })();

        return carregamentoContaEmCurso;
    }

    // Primeiro instala o listener; depois consulta a sessão já existente.
    // Isto elimina a corrida em que INITIAL_SESSION chega antes deste módulo
    // estar pronto e deixa o dashboard permanentemente com valores a zero.
    window.addEventListener("abecassis:authenticated", event => {
        const user = event.detail?.user;
        if (user) carregarConta(user);
    });

    (async function recuperarSessaoAoArrancar() {
        try {
            const { data, error } = await supabase.auth.getSession();
            if (error) throw error;
            if (data?.session?.user) {
                console.info("Abecassis Finance: sessão recuperada no arranque; a carregar dados da nuvem.");
                await carregarConta(data.session.user);
            } else {
                console.info("Abecassis Finance: nenhuma sessão activa no arranque.");
            }
        } catch (erro) {
            console.error("Abecassis Finance: falha ao recuperar sessão no arranque:", erro);
        }
    })();
})();
