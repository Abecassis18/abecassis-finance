
// =====================================
// ABECASSIS FINANCE — SINCRONIZAÇÃO SUPABASE
// Sincronização segura entre dispositivos.
// Utiliza autenticação e políticas RLS.
// Nunca utilizar a chave service_role aqui.
// =====================================

(() => {
    const supabase = window.supabaseClient;

    if (!supabase) {
        console.error("Cliente Supabase indisponível.");
        return;
    }

    let userIdAtual = null;
    let temporizadorSync = null;
    let sincronizacaoEmCurso = Promise.resolve();
    let dadosCarregadosDaNuvem = false;

    // -------------------------------------
    // UTILITÁRIOS
    // -------------------------------------

    function gerarIdSeguro() {
        if (window.crypto?.randomUUID) {
            return window.crypto.randomUUID();
        }

        return `mov-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }

    function guardarLocalmente() {
        localStorage.setItem(
            "abecassisMovimentos",
            JSON.stringify(movimentos)
        );

        localStorage.setItem(
            "abecassisInvestimentos",
            JSON.stringify(investimentos)
        );

        localStorage.setItem(
            "abecassisCategorias",
            JSON.stringify(categorias)
        );
    }

    // Corrige IDs vazios ou repetidos sem alterar os restantes dados.
    function normalizarIdsMovimentos(lista) {
        const idsVistos = new Set();
        let alterados = 0;

        lista.forEach(movimento => {
            let id = movimento?.id == null
                ? ""
                : String(movimento.id).trim();

            if (
                !id ||
                id === "undefined" ||
                id === "null" ||
                idsVistos.has(id)
            ) {
                do {
                    id = gerarIdSeguro();
                } while (idsVistos.has(id));

                movimento.id = id;
                alterados++;
            } else {
                movimento.id = id;
            }

            idsVistos.add(id);
        });

        if (alterados) {
            localStorage.setItem(
                "abecassisMovimentos",
                JSON.stringify(lista)
            );

            console.info(
                `${alterados} movimento(s) receberam IDs únicos.`
            );
        }

        return alterados;
    }

    // Une dados locais e remotos sem eliminar registos.
    function mesclarPorId(locais, remotos) {
        const mapa = new Map();

        (remotos || []).forEach(item => {
            mapa.set(String(item.id), item);
        });

        // Os dados locais prevalecem em caso de conflito.
        (locais || []).forEach(item => {
            mapa.set(String(item.id), item);
        });

        return [...mapa.values()];
    }

    function mesclarCategorias(locais, remotas) {
        const mapa = new Map();

        [...(remotas || []), ...(locais || [])].forEach(item => {
            if (item?.nome && item?.tipo) {
                mapa.set(
                    `${item.nome}::${item.tipo}`,
                    { nome: item.nome, tipo: item.tipo }
                );
            }
        });

        return mapa.size
            ? [...mapa.values()]
            : [...categoriasPadrao];
    }

    function criarBackupLocal() {
        const backup = {
            exportadoEm: new Date().toISOString(),
            movimentos: JSON.parse(
                localStorage.getItem("abecassisMovimentos") || "[]"
            ),
            investimentos: JSON.parse(
                localStorage.getItem("abecassisInvestimentos") || "[]"
            ),
            categorias: JSON.parse(
                localStorage.getItem("abecassisCategorias") || "[]"
            )
        };

        const blob = new Blob(
            [JSON.stringify(backup, null, 2)],
            { type: "application/json" }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download =
            `abecassis-backup-${new Date().toISOString().slice(0, 10)}.json`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    // -------------------------------------
    // CONVERSÃO DOS DADOS
    // -------------------------------------

    function movimentoDaNuvem(row) {
        return {
            id: String(row.id),
            tipo: row.tipo,
            descricao: row.descricao,
            categoria: row.categoria,
            valor: Number(row.valor),
            data: row.data,
            investimentoId: row.investimento_id || null
        };
    }

    function investimentoDaNuvem(row) {
        return {
            id: String(row.id),
            nome: row.nome,
            plataforma: row.plataforma,
            tipo: row.tipo,
            capital: Number(row.capital),
            dataEntrada: row.data_entrada,
            vencimento: row.vencimento || "",
            rentabilidade: Number(row.rentabilidade || 0),
            rendimentosRecebidos: Number(row.rendimentos_recebidos || 0),
            capitalDevolvido: Number(row.capital_devolvido || 0),
            estado: "Ativo",
            movimentoCapitalRegistado: true
        };
    }

    function movimentoParaNuvem(item) {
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

    function investimentoParaNuvem(item) {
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

    // -------------------------------------
    // LEITURA DA NUVEM
    // -------------------------------------

    async function obterDadosNuvem() {
        const [mov, inv, cat] = await Promise.all([
            supabase
                .from("movimentos")
                .select("*")
                .eq("user_id", userIdAtual),

            supabase
                .from("investimentos")
                .select("*")
                .eq("user_id", userIdAtual),

            supabase
                .from("categorias")
                .select("*")
                .eq("user_id", userIdAtual)
        ]);

        if (mov.error) throw mov.error;
        if (inv.error) throw inv.error;
        if (cat.error) throw cat.error;

        return {
            movimentos: mov.data || [],
            investimentos: inv.data || [],
            categorias: cat.data || []
        };
    }

    // -------------------------------------
    // ENVIO PARA A NUVEM
    // -------------------------------------

    async function enviarLotes(tabela, rows) {
        const tamanhoLote = 100;

        for (let i = 0; i < rows.length; i += tamanhoLote) {
            const lote = rows.slice(i, i + tamanhoLote);

            const { error } = await supabase
                .from(tabela)
                .upsert(lote, {
                    onConflict: "id,user_id"
                });

            if (error) {
                console.error(`Erro na tabela ${tabela}:`, error);
                throw error;
            }
        }
    }

    async function sincronizarCategorias() {
        const rows = categorias.map(item => ({
            user_id: userIdAtual,
            nome: item.nome,
            tipo: item.tipo
        }));

        if (!rows.length) return;

        const { error } = await supabase
            .from("categorias")
            .upsert(rows, {
                onConflict: "user_id,nome,tipo"
            });

        if (error) throw error;
    }

    async function sincronizarInvestimentos() {
        const rows = investimentos.map(investimentoParaNuvem);

        if (rows.length) {
            await enviarLotes("investimentos", rows);
        }

        // Confirma que os investimentos chegaram à nuvem.
        const { data, error } = await supabase
            .from("investimentos")
            .select("id")
            .eq("user_id", userIdAtual);

        if (error) throw error;

        const idsNuvem = new Set(
            (data || []).map(item => String(item.id))
        );

        const emFalta = rows.filter(
            item => !idsNuvem.has(String(item.id))
        );

        if (emFalta.length) {
            throw new Error(
                `${emFalta.length} investimento(s) não foram confirmados na nuvem.`
            );
        }
    }

    async function sincronizarMovimentos() {
        normalizarIdsMovimentos(movimentos);

        const rows = movimentos.map(movimentoParaNuvem);

        if (rows.length) {
            await enviarLotes("movimentos", rows);
        }

        // Confirma que os movimentos chegaram à nuvem.
        const { data, error } = await supabase
            .from("movimentos")
            .select("id")
            .eq("user_id", userIdAtual);

        if (error) throw error;

        const idsNuvem = new Set(
            (data || []).map(item => String(item.id))
        );

        const emFalta = rows.filter(
            item => !idsNuvem.has(String(item.id))
        );

        if (emFalta.length) {
            throw new Error(
                `${emFalta.length} movimento(s) não foram confirmados na nuvem.`
            );
        }

        console.info(
            `Movimentos confirmados na nuvem: ${rows.length}`
        );
    }

    // -------------------------------------
    // SINCRONIZAÇÃO COMPLETA
    // -------------------------------------

    async function sincronizarTudo() {
        if (!userIdAtual || !dadosCarregadosDaNuvem) return;

        normalizarIdsMovimentos(movimentos);

        // Primeiro investimentos, depois movimentos,
        // para respeitar a relação entre as duas tabelas.
        await sincronizarCategorias();
        await sincronizarInvestimentos();
        await sincronizarMovimentos();

        guardarLocalmente();

        localStorage.setItem(
            `abecassisCloudSyncConcluida_${userIdAtual}`,
            "true"
        );

        console.info(
            "Abecassis Finance: sincronização concluída e verificada.",
            {
                movimentos: movimentos.length,
                investimentos: investimentos.length,
                categorias: categorias.length
            }
        );
    }

    window.agendarSincronizacaoNuvem = function() {
        if (!userIdAtual || !dadosCarregadosDaNuvem) return;

        clearTimeout(temporizadorSync);

        temporizadorSync = setTimeout(() => {
            sincronizacaoEmCurso = sincronizacaoEmCurso
                .then(sincronizarTudo)
                .catch(erro => {
                    console.error(
                        "Erro ao sincronizar com Supabase:",
                        erro
                    );

                    alert(
                        "Não foi possível concluir a sincronização. " +
                        "Os dados locais foram preservados. " +
                        "Consulta a consola para ver o erro."
                    );
                });
        }, 500);
    };

    // -------------------------------------
    // CARREGAR A CONTA
    // -------------------------------------

    async function carregarConta(user) {
        if (!user?.id || user.id === userIdAtual) return;

        userIdAtual = user.id;
        dadosCarregadosDaNuvem = false;
        window.abecassisCloudReady = false;

        try {
            const nuvem = await obterDadosNuvem();

            const movimentosLocais = JSON.parse(
                localStorage.getItem("abecassisMovimentos") || "[]"
            );

            const investimentosLocais = JSON.parse(
                localStorage.getItem("abecassisInvestimentos") || "[]"
            );

            const categoriasLocais = JSON.parse(
                localStorage.getItem("abecassisCategorias") || "[]"
            );

            // Preserva e corrige os IDs locais antes de combinar os dados.
            normalizarIdsMovimentos(movimentosLocais);

            // Faz união dos dados locais e remotos.
            // Nunca substitui uma lista local preenchida por uma lista
            // remota vazia ou incompleta.
            movimentos = mesclarPorId(
                movimentosLocais,
                nuvem.movimentos.map(movimentoDaNuvem)
            );

            investimentos = mesclarPorId(
                investimentosLocais,
                nuvem.investimentos.map(investimentoDaNuvem)
            );

            categorias = mesclarCategorias(
                categoriasLocais,
                nuvem.categorias
            );

            normalizarIdsMovimentos(movimentos);

            guardarLocalmente();

            dadosCarregadosDaNuvem = true;
            window.abecassisCloudReady = true;

            window.inicializarAppComDados();

            // Agenda a sincronização após a aplicação carregar os dados.
            window.agendarSincronizacaoNuvem();

            console.info(
                "Dados carregados e preparados para sincronização:",
                {
                    movimentos: movimentos.length,
                    investimentos: investimentos.length,
                    categorias: categorias.length
                }
            );

        } catch (erro) {
            console.error(
                "Erro ao carregar dados do Supabase:",
                erro
            );

            userIdAtual = null;
            dadosCarregadosDaNuvem = false;
            window.abecassisCloudReady = false;

            alert(
                "Não foi possível carregar os dados da nuvem. " +
                "Os dados locais foram preservados."
            );
        }
    }

    // -------------------------------------
    // AUTENTICAÇÃO
    // -------------------------------------

    // O estado começa explicitamente como não sincronizado.
    window.abecassisCloudReady = false;

    // Recebe novos logins e alterações de sessão.
    window.addEventListener(
        "abecassis:authenticated",
        event => {
            const user = event.detail?.user;
            if (user) carregarConta(user);
        }
    );

    // Recupera uma sessão que já existia antes de este ficheiro
    // instalar o listener, evitando perder o evento inicial de autenticação.
    (async function verificarSessaoExistente() {
        try {
            const { data, error } = await supabase.auth.getSession();
            if (error) throw error;

            if (data?.session?.user) {
                console.info(
                    "Sessão existente detetada; a iniciar carregamento da nuvem."
                );
                await carregarConta(data.session.user);
            } else {
                console.info(
                    "Nenhuma sessão ativa. A sincronização aguardará pelo login."
                );
            }
        } catch (erro) {
            console.error(
                "Não foi possível verificar a sessão inicial do Supabase:",
                erro
            );
        }
    })();

})();
