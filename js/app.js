
// =====================================
// ABECASSIS FINANCE
// Gestão financeira pessoal
// =====================================

// 1. CONFIGURAÇÕES

let saldoInicial = (() => {
    const guardado = Number(localStorage.getItem("abecassisSaldoInicial"));
    return Number.isFinite(guardado) ? guardado : 1000;
})();

const formatoEuro = new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR"
});

function numero(valor) {
    const resultado = Number(valor);
    return Number.isFinite(resultado) ? resultado : 0;
}

function dataHoje() {
    const data = new Date();
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const dia = String(data.getDate()).padStart(2, "0");
    return `${ano}-${mes}-${dia}`;
}

function mesAtual() {
    return dataHoje().slice(0, 7);
}

function carregar(chave, padrao) {
    try {
        return JSON.parse(localStorage.getItem(chave)) ?? padrao;
    } catch (erro) {
        console.error("Erro ao carregar dados:", erro);
        return padrao;
    }
}

// 2. CARREGAR DADOS

let movimentos = carregar("abecassisMovimentos", []);
let investimentos = carregar("abecassisInvestimentos", []);
let categorias = carregar("abecassisCategorias", null);

let indiceEmEdicao = null;
let investimentoEmEdicaoId = null;
let orcamentosLazer = carregar("abecassisOrcamentosLazer", {});
let mesOrcamentoSelecionado = mesAtual();
if (!orcamentosLazer || typeof orcamentosLazer !== "object") orcamentosLazer = {};

if (!Array.isArray(movimentos)) movimentos = [];
if (!Array.isArray(investimentos)) investimentos = [];

// 3. CATEGORIAS

const categoriasPadrao = [
    { nome: "Salário", tipo: "receita" },
    { nome: "Outros rendimentos", tipo: "receita" },

    { nome: "Alimentação", tipo: "despesa" },
    { nome: "Lazer", tipo: "despesa" },
    { nome: "Transportes", tipo: "despesa" },
    { nome: "Saúde", tipo: "despesa" },
    { nome: "Habitação", tipo: "despesa" },
    { nome: "Subscrições", tipo: "despesa" },

    { nome: "P2P", tipo: "investimento" },
    { nome: "ETF", tipo: "investimento" },
    { nome: "Binance / DeFi", tipo: "investimento" },
    { nome: "Reserva de capital", tipo: "investimento" },
    { nome: "Outros investimentos", tipo: "investimento" },

    { nome: "Capital recuperado", tipo: "capital_recuperado" },
    { nome: "Juros de investimentos", tipo: "rendimento_investimento" }
];

if (!Array.isArray(categorias)) {
    categorias = [...categoriasPadrao];
} else {
    categorias = categorias.filter(categoria =>
        categoria &&
        typeof categoria.nome === "string" &&
        typeof categoria.tipo === "string"
    );

    categoriasPadrao.forEach(function(novaCategoria) {
        const existe = categorias.some(function(categoria) {
            return categoria.nome === novaCategoria.nome &&
                   categoria.tipo === novaCategoria.tipo;
        });

        if (!existe) categorias.push(novaCategoria);
    });
}

// 4. GUARDAR DADOS

function guardarMovimentos() {
    localStorage.setItem("abecassisMovimentos", JSON.stringify(movimentos));
    if (window.abecassisCloudReady) window.agendarSincronizacaoNuvem?.();
}

function guardarInvestimentos() {
    localStorage.setItem("abecassisInvestimentos", JSON.stringify(investimentos));
    if (window.abecassisCloudReady) window.agendarSincronizacaoNuvem?.();
}

function guardarCategorias() {
    localStorage.setItem("abecassisCategorias", JSON.stringify(categorias));
    if (window.abecassisCloudReady) window.agendarSincronizacaoNuvem?.();
}

// 5. TIPOS DE MOVIMENTO

const nomesTipos = {
    receita: "Receita",
    despesa: "Despesa",
    investimento: "Investimento",
    capital_recuperado: "Capital recuperado",
    rendimento_investimento: "Juros de investimentos"
};

function prepararTiposMovimento() {
    const campo = document.getElementById("tipo");
    if (!campo) return;

    Object.entries(nomesTipos).forEach(function([valor, texto]) {
        const existe = Array.from(campo.options).some(opcao => opcao.value === valor);

        if (!existe) {
            const opcao = document.createElement("option");
            opcao.value = valor;
            opcao.textContent = texto;
            campo.appendChild(opcao);
        }
    });
}

// 6. ATUALIZAR CATEGORIAS

function atualizarCategorias() {
    const tipo = document.getElementById("tipo").value;
    const campo = document.getElementById("categoria");

    campo.innerHTML = "";

    categorias
        .filter(categoria => categoria.tipo === tipo)
        .forEach(function(categoria) {
            const opcao = document.createElement("option");
            opcao.value = categoria.nome;
            opcao.textContent = categoria.nome;
            campo.appendChild(opcao);
        });
}

function atualizarFiltroCategorias() {
    const filtro = document.getElementById("filterCategory");
    const anterior = filtro.value;

    filtro.innerHTML = "";

    const todas = document.createElement("option");
    todas.value = "todas";
    todas.textContent = "Todas as categorias";
    filtro.appendChild(todas);

    [...new Set(categorias.map(categoria => categoria.nome))]
        .forEach(function(nome) {
            const opcao = document.createElement("option");
            opcao.value = nome;
            opcao.textContent = nome;
            filtro.appendChild(opcao);
        });

    filtro.value = [...filtro.options].some(opcao => opcao.value === anterior)
        ? anterior
        : "todas";
}

// 7. CRIAR MOVIMENTOS

function criarMovimento(tipo, descricao, categoria, valor, data, investimentoId = null) {
    const movimento = {
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        tipo,
        descricao,
        categoria,
        valor: numero(valor),
        data: data || dataHoje(),
        investimentoId
    };

    movimentos.push(movimento);
    return movimento;
}

// 8. MIGRAR INVESTIMENTOS ANTIGOS

function migrarInvestimentosAntigos() {
    let alterado = false;

    investimentos.forEach(function(investimento) {
        if (investimento.movimentoCapitalRegistado) return;

        if (!investimento.id) {
            investimento.id =
                `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        }

        const capital = numero(investimento.capital);
        const devolvido = numero(investimento.capitalDevolvido);
        const juros = numero(investimento.rendimentosRecebidos);

        if (capital > 0) {
            criarMovimento(
                "investimento",
                `Investimento: ${investimento.nome}`,
                investimento.tipo || "Outros investimentos",
                capital,
                investimento.dataEntrada || dataHoje(),
                investimento.id
            );
        }

        if (devolvido > 0) {
            criarMovimento(
                "capital_recuperado",
                `Capital recuperado: ${investimento.nome}`,
                "Capital recuperado",
                devolvido,
                dataHoje(),
                investimento.id
            );
        }

        if (juros > 0) {
            criarMovimento(
                "rendimento_investimento",
                `Juros recebidos: ${investimento.nome}`,
                "Juros de investimentos",
                juros,
                dataHoje(),
                investimento.id
            );
        }

        investimento.movimentoCapitalRegistado = true;
        alterado = true;
    });

    if (alterado) {
        guardarInvestimentos();
        guardarMovimentos();
    }
}

// 9. SALDO DISPONÍVEL

window.definirSaldoInicialLocal = function(valor) {
    const numeroSaldo = Number(valor);
    if (!Number.isFinite(numeroSaldo)) return;
    saldoInicial = numeroSaldo;
    localStorage.setItem("abecassisSaldoInicial", String(numeroSaldo));
    const campo = document.getElementById("initialBalanceInput");
    if (campo) campo.value = numeroSaldo;
};

function calcularSaldo() {
    let saldo = saldoInicial;

    movimentos.forEach(function(movimento) {
        const valor = numero(movimento.valor);

        if (
            movimento.tipo === "receita" ||
            movimento.tipo === "capital_recuperado" ||
            movimento.tipo === "rendimento_investimento"
        ) {
            saldo += valor;
        }

        if (
            movimento.tipo === "despesa" ||
            movimento.tipo === "investimento"
        ) {
            saldo -= valor;
        }
    });

    return saldo;
}

// 10. REGISTAR INVESTIMENTO

const investmentForm = document.getElementById("investmentForm");

investmentForm.addEventListener("submit", function(event) {
    event.preventDefault();
    const nome = document.getElementById("investmentName").value.trim();
    const plataforma = document.getElementById("investmentPlatform").value.trim();
    const tipo = document.getElementById("investmentType").value;
    const capital = numero(document.getElementById("investmentCapital").value);
    const dataEntrada = document.getElementById("investmentStartDate").value;
    const vencimento = document.getElementById("investmentMaturity").value;
    const rentabilidade = numero(document.getElementById("investmentReturn").value);
    if (!nome || !plataforma || !tipo || capital <= 0 || !dataEntrada) { alert("Preenche os campos obrigatórios do investimento."); return; }

    if (investimentoEmEdicaoId) {
        const inv = investimentos.find(i => String(i.id) === String(investimentoEmEdicaoId));
        if (!inv) return;
        if (capital < numero(inv.capitalDevolvido)) { alert("O capital não pode ser inferior ao montante já recuperado."); return; }
        Object.assign(inv, { nome, plataforma, tipo, capital, dataEntrada, vencimento, rentabilidade });
        const inicial = movimentos.find(m => String(m.investimentoId) === String(inv.id) && m.tipo === "investimento");
        if (inicial) Object.assign(inicial, { descricao: `Investimento: ${nome}`, categoria: tipo, valor: capital, data: dataEntrada });
        cancelarEdicaoInvestimento(); guardarInvestimentos(); guardarMovimentos(); atualizarTudo(); alert("Investimento atualizado com sucesso!"); return;
    }

    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    investimentos.push({ id, nome, plataforma, tipo, capital, dataEntrada, vencimento, rentabilidade, rendimentosRecebidos: 0, capitalDevolvido: 0, estado: "Ativo", movimentoCapitalRegistado: true });
    criarMovimento("investimento", `Investimento: ${nome}`, tipo, capital, dataEntrada, id);
    guardarInvestimentos(); guardarMovimentos(); investmentForm.reset(); atualizarTudo(); alert("Investimento registado com sucesso!");
});

function cancelarEdicaoInvestimento() {
    investimentoEmEdicaoId = null;
    investmentForm.reset();
    document.getElementById("investmentReturn").value = "0";
    document.getElementById("investmentSubmitButton").textContent = "Registar investimento";
    document.getElementById("cancelInvestmentEdit").hidden = true;
}

// 11. ATUALIZAR LISTA DE INVESTIMENTOS

function atualizarListaInvestimentos() {
    const lista = document.getElementById("investmentList");
    lista.innerHTML = "";

    investimentos.forEach(function(investimento) {
        const linha = document.createElement("tr");

        const capital = numero(investimento.capital);
        const devolvido = numero(investimento.capitalDevolvido);
        const juros = numero(investimento.rendimentosRecebidos);
        const rentabilidade = numero(investimento.rentabilidade);

        let estado = "Ativo";

        if (devolvido >= capital) {
            estado = "Concluído";
        } else if (devolvido > 0) {
            estado = "Parcialmente devolvido";
        }

        investimento.estado = estado;

        const vencimento = investimento.vencimento
            ? new Date(investimento.vencimento + "T12:00:00").toLocaleDateString("pt-PT")
            : "Sem vencimento";

        const valores = [
            investimento.nome,
            investimento.plataforma,
            formatoEuro.format(capital),
            vencimento,
            `${rentabilidade.toFixed(2)}%`,
            formatoEuro.format(juros),
            formatoEuro.format(devolvido),
            estado
        ];

        valores.forEach(function(valor) {
            const coluna = document.createElement("td"); coluna.textContent = valor; linha.appendChild(coluna);
        });
        const acoes = document.createElement("td");
        const editar = document.createElement("button"); editar.type = "button"; editar.className = "edit-button"; editar.dataset.investmentId = investimento.id; editar.textContent = "Editar";
        const eliminar = document.createElement("button"); eliminar.type = "button"; eliminar.className = "delete-button"; eliminar.dataset.investmentId = investimento.id; eliminar.textContent = "Eliminar";
        acoes.append(editar, eliminar); linha.appendChild(acoes);
        lista.appendChild(linha);
    });

    if (investimentos.length === 0) {
        const linha = document.createElement("tr");
        const coluna = document.createElement("td");
        coluna.colSpan = 9;
        coluna.textContent = "Ainda não existem investimentos registados.";
        coluna.style.textAlign = "center";
        coluna.style.padding = "20px";
        linha.appendChild(coluna);
        lista.appendChild(linha);
    }

    guardarInvestimentos();
}

document.getElementById("investmentList").addEventListener("click", function(event) {
    const botao = event.target.closest("button");
    if (!botao?.dataset.investmentId) return;
    const inv = investimentos.find(i => String(i.id) === String(botao.dataset.investmentId));
    if (!inv) return;
    if (botao.classList.contains("edit-button")) {
        investimentoEmEdicaoId = inv.id;
        document.getElementById("investmentName").value = inv.nome || "";
        document.getElementById("investmentPlatform").value = inv.plataforma || "";
        document.getElementById("investmentType").value = inv.tipo || "P2P";
        document.getElementById("investmentCapital").value = inv.capital;
        document.getElementById("investmentStartDate").value = inv.dataEntrada || "";
        document.getElementById("investmentMaturity").value = inv.vencimento || "";
        document.getElementById("investmentReturn").value = inv.rentabilidade || 0;
        document.getElementById("investmentSubmitButton").textContent = "Guardar alterações";
        document.getElementById("cancelInvestmentEdit").hidden = false;
        document.getElementById("investmentForm").scrollIntoView({behavior:"smooth",block:"center"});
    } else if (botao.classList.contains("delete-button")) {
        if (!confirm(`Eliminar «${inv.nome}» e todos os movimentos associados? Esta ação não pode ser desfeita.`)) return;
        movimentos = movimentos.filter(m => String(m.investimentoId) !== String(inv.id));
        investimentos = investimentos.filter(i => String(i.id) !== String(inv.id));
        guardarInvestimentos(); guardarMovimentos(); atualizarTudo();
    }
});

// 12. PREENCHER A LISTA DE INVESTIMENTOS NO FORMULÁRIO DE RECEBIMENTOS

function atualizarSelecaoRecebimentos() {
    const campo = document.getElementById("receiptInvestment");
    const anterior = campo.value;

    campo.innerHTML = "";

    const inicial = document.createElement("option");
    inicial.value = "";
    inicial.textContent = "Seleciona um investimento";
    campo.appendChild(inicial);

    investimentos.forEach(function(investimento) {
        const opcao = document.createElement("option");
        opcao.value = investimento.id;
        opcao.textContent =
            `${investimento.nome} — ${investimento.plataforma}`;
        campo.appendChild(opcao);
    });

    if ([...campo.options].some(opcao => opcao.value === anterior)) {
        campo.value = anterior;
    }
}

// 13. REGISTAR RECEBIMENTOS DE INVESTIMENTOS

const investmentReceiptForm =
    document.getElementById("investmentReceiptForm");

investmentReceiptForm.addEventListener("submit", function(event) {
    event.preventDefault();

    const investimentoId =
        document.getElementById("receiptInvestment").value;

    const tipoRecebimento =
        document.getElementById("receiptType").value;

    const valor =
        numero(document.getElementById("receiptAmount").value);

    const data =
        document.getElementById("receiptDate").value;

    const investimento = investimentos.find(function(item) {
        return item.id === investimentoId;
    });

    if (!investimento) {
        alert("Seleciona um investimento válido.");
        return;
    }

    if (valor <= 0 || !data) {
        alert("Indica um valor e uma data válidos.");
        return;
    }

    const capitalInicial = numero(investimento.capital);
    const capitalJaDevolvido = numero(investimento.capitalDevolvido);

    if (tipoRecebimento === "capital_recuperado") {
        const capitalPorDevolver = capitalInicial - capitalJaDevolvido;

        if (valor > capitalPorDevolver + 0.001) {
            alert(
                `O capital ainda por recuperar é ${formatoEuro.format(capitalPorDevolver)}.`
            );
            return;
        }

        investimento.capitalDevolvido =
            capitalJaDevolvido + valor;

        criarMovimento(
            "capital_recuperado",
            `Capital recuperado: ${investimento.nome}`,
            "Capital recuperado",
            valor,
            data,
            investimento.id
        );
    }

    if (tipoRecebimento === "rendimento_investimento") {
        investimento.rendimentosRecebidos =
            numero(investimento.rendimentosRecebidos) + valor;

        criarMovimento(
            "rendimento_investimento",
            `Juros recebidos: ${investimento.nome}`,
            "Juros de investimentos",
            valor,
            data,
            investimento.id
        );
    }

    guardarInvestimentos();
    guardarMovimentos();

    investmentReceiptForm.reset();

    // Colocar novamente a data de hoje no formulário.
    document.getElementById("receiptDate").value = dataHoje();

    atualizarTudo();

    alert("Recebimento registado com sucesso!");
});


// 14. RESUMO DOS INVESTIMENTOS

function atualizarResumoInvestimentos() {
    let totalInvestido = 0;
    let totalRendimentos = 0;
    let ativos = 0;

    const plataformas = {};

    investimentos.forEach(function(investimento) {
        const capital = numero(investimento.capital);
        const devolvido = numero(investimento.capitalDevolvido);
        const juros = numero(investimento.rendimentosRecebidos);

        totalInvestido += Math.max(0, capital - devolvido);
        totalRendimentos += juros;

        if (devolvido < capital) ativos++;

        const plataforma = investimento.plataforma || "Outra";
        plataformas[plataforma] = (plataformas[plataforma] || 0) + 1;
    });

    document.getElementById("totalInvestido").textContent =
        formatoEuro.format(totalInvestido);

    document.getElementById("totalRendimentos").textContent =
        formatoEuro.format(totalRendimentos);

    document.getElementById("investimentosAtivos").textContent = ativos;

    const lista = document.getElementById("listaPlataformas");
    lista.innerHTML = "";

    Object.entries(plataformas).forEach(function([nome, quantidade]) {
        const paragrafo = document.createElement("p");
        paragrafo.textContent = `${nome}: ${quantidade}`;
        lista.appendChild(paragrafo);
    });

    if (Object.keys(plataformas).length === 0) {
        const paragrafo = document.createElement("p");
        paragrafo.textContent = "Ainda não existem investimentos registados.";
        lista.appendChild(paragrafo);
    }
}


// 15. ATUALIZAR PAINEL PRINCIPAL

function atualizarPainel() {
    let receitas = 0;
    let despesas = 0;
    let juros = 0;

    movimentos.forEach(function(movimento) {
        const valor = numero(movimento.valor);

        if (movimento.tipo === "receita") receitas += valor;
        if (movimento.tipo === "despesa") despesas += valor;
        if (movimento.tipo === "rendimento_investimento") juros += valor;
    });

    // Compatibilidade com o novo dashboard e com os IDs antigos.
    // O dashboard novo usa dashCash/dashInterest/dashExpenses.
    const saldoAtual = formatoEuro.format(calcularSaldo());
    const totalReceitas = formatoEuro.format(receitas + juros);
    const totalDespesas = formatoEuro.format(despesas);

    const campoSaldo = document.getElementById("saldoAtual");
    if (campoSaldo) campoSaldo.textContent = saldoAtual;

    const campoReceitas = document.getElementById("totalReceitas");
    if (campoReceitas) campoReceitas.textContent = totalReceitas;

    const campoDespesas = document.getElementById("totalDespesas");
    if (campoDespesas) campoDespesas.textContent = totalDespesas;
}


// 16. RESUMO FINANCEIRO MENSAL

function calcularSaldoAte(dataLimite) {
    let saldo = saldoInicial;

    movimentos.forEach(function(movimento) {
        if (!movimento.data || movimento.data > dataLimite) return;

        const valor = numero(movimento.valor);

        if (
            movimento.tipo === "receita" ||
            movimento.tipo === "capital_recuperado" ||
            movimento.tipo === "rendimento_investimento"
        ) {
            saldo += valor;
        }

        if (
            movimento.tipo === "despesa" ||
            movimento.tipo === "investimento"
        ) {
            saldo -= valor;
        }
    });

    return saldo;
}

function obterLimitesMes(mesSelecionado) {
    const [ano, mes] = mesSelecionado.split("-").map(Number);
    const ultimoDia = new Date(ano, mes, 0).getDate();
    const dataInicio = `${mesSelecionado}-01`;
    const dataFim = `${mesSelecionado}-${String(ultimoDia).padStart(2, "0")}`;
    const diaAnterior = new Date(ano, mes - 1, 0);
    const dataAnterior = [
        diaAnterior.getFullYear(),
        String(diaAnterior.getMonth() + 1).padStart(2, "0"),
        String(diaAnterior.getDate()).padStart(2, "0")
    ].join("-");

    return { dataInicio, dataFim, dataAnterior };
}

function escaparHTML(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, function(caractere) {
        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[caractere];
    });
}

function formatarDataRelatorio(data) {
    if (!data) return "Sem data";
    const partes = data.split("-");
    if (partes.length !== 3) return data;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function gerarRelatorioMensalPDF() {
    const campoMes = document.getElementById("selectedMonth");
    const mesSelecionado = campoMes?.value || mesAtual();
    const { dataInicio, dataFim, dataAnterior } = obterLimitesMes(mesSelecionado);

    const movimentosDoMes = movimentos
        .filter(movimento => movimento.data &&
            movimento.data >= dataInicio && movimento.data <= dataFim)
        .slice()
        .sort((a, b) => {
            const comparacaoData = String(a.data).localeCompare(String(b.data));
            return comparacaoData || String(a.id || "").localeCompare(String(b.id || ""));
        });

    const totais = {
        receitas: 0,
        despesas: 0,
        juros: 0,
        capitalRecuperado: 0,
        capitalInvestido: 0
    };

    movimentosDoMes.forEach(function(movimento) {
        const valor = numero(movimento.valor);
        if (movimento.tipo === "receita") totais.receitas += valor;
        if (movimento.tipo === "despesa") totais.despesas += valor;
        if (movimento.tipo === "rendimento_investimento") totais.juros += valor;
        if (movimento.tipo === "capital_recuperado") totais.capitalRecuperado += valor;
        if (movimento.tipo === "investimento") totais.capitalInvestido += valor;
    });

    const saldoInicialMes = calcularSaldoAte(dataAnterior);
    const saldoFinalMes = calcularSaldoAte(dataFim);

    const nomeMes = new Date(`${mesSelecionado}-01T12:00:00`).toLocaleDateString(
        "pt-PT", { month: "long", year: "numeric" }
    );

    const linhasMovimentos = movimentosDoMes.length
        ? movimentosDoMes.map(function(movimento) {
            const positivo = [
                "receita", "capital_recuperado", "rendimento_investimento"
            ].includes(movimento.tipo);

            const sinal = positivo ? "+" : "−";
            const valor = `${sinal} ${formatoEuro.format(numero(movimento.valor))}`;

            return `<tr>
                <td>${escaparHTML(formatarDataRelatorio(movimento.data))}</td>
                <td>${escaparHTML(movimento.descricao || "—")}</td>
                <td>${escaparHTML(movimento.categoria || "—")}</td>
                <td>${escaparHTML(nomesTipos[movimento.tipo] || movimento.tipo)}</td>
                <td class="amount">${escaparHTML(valor)}</td>
            </tr>`;
        }).join("")
        : `<tr><td colspan="5" class="empty">Não existem movimentos registados neste mês.</td></tr>`;

    const html = `<!DOCTYPE html>
<html lang="pt-PT">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Relatório financeiro — ${escaparHTML(nomeMes)}</title>
<style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #241b35; margin: 0; font-size: 11px; }
    header { border-bottom: 3px solid #7c3aed; padding-bottom: 14px; margin-bottom: 20px; }
    h1 { font-size: 24px; margin: 0 0 5px; color: #4c1d95; }
    header p { margin: 0; color: #6b6178; }
    h2 { font-size: 15px; margin: 22px 0 10px; color: #4c1d95; }
    .period { font-size: 15px; font-weight: bold; text-transform: capitalize; margin-top: 15px; }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
    .metric { border: 1px solid #ded5ed; border-radius: 7px; padding: 10px; break-inside: avoid; }
    .metric span { display: block; color: #6b6178; margin-bottom: 5px; }
    .metric strong { font-size: 15px; }
    .balance { background: #f3edff; border-color: #c4b5fd; }
    .note { color: #6b6178; font-size: 10px; line-height: 1.5; margin-top: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { padding: 8px 6px; border-bottom: 1px solid #e8e2ef; text-align: left; vertical-align: top; }
    th { background: #f3edff; color: #4c1d95; font-size: 10px; }
    td { overflow-wrap: anywhere; }
    .amount { text-align: right; white-space: nowrap; }
    .empty { text-align: center; color: #6b6178; padding: 18px; }
    footer { margin-top: 24px; border-top: 1px solid #ded5ed; padding-top: 8px; color: #81768e; font-size: 9px; }
    .toolbar { margin: 0 0 18px; display: flex; justify-content: flex-end; }
    .toolbar button { background: #6d28d9; color: white; border: 0; border-radius: 6px; padding: 9px 14px; cursor: pointer; }
    @media print { .toolbar { display: none; } }
</style>
</head>
<body>
<div class="toolbar"><button onclick="window.print()">Imprimir / Guardar como PDF</button></div>
<header>
    <h1>Abecassis Finance</h1>
    <p>Relatório financeiro mensal</p>
    <div class="period">${escaparHTML(nomeMes)}</div>
</header>
<h2>Resumo financeiro</h2>
<div class="grid">
    <div class="metric balance"><span>Saldo inicial do mês</span><strong>${escaparHTML(formatoEuro.format(saldoInicialMes))}</strong></div>
    <div class="metric balance"><span>Saldo final do mês</span><strong>${escaparHTML(formatoEuro.format(saldoFinalMes))}</strong></div>
    <div class="metric"><span>Receitas (salário e outros)</span><strong>${escaparHTML(formatoEuro.format(totais.receitas))}</strong></div>
    <div class="metric"><span>Despesas</span><strong>${escaparHTML(formatoEuro.format(totais.despesas))}</strong></div>
    <div class="metric"><span>Juros recebidos de investimentos</span><strong>${escaparHTML(formatoEuro.format(totais.juros))}</strong></div>
    <div class="metric"><span>Capital recuperado</span><strong>${escaparHTML(formatoEuro.format(totais.capitalRecuperado))}</strong></div>
    <div class="metric"><span>Capital investido</span><strong>${escaparHTML(formatoEuro.format(totais.capitalInvestido))}</strong></div>
</div>
<p class="note">Nota: o capital recuperado é uma devolução de capital previamente investido e não é contabilizado como receita. Os juros recebidos são apresentados separadamente como rendimento de investimento. O saldo final considera os movimentos registados até ao último dia do mês selecionado.</p>
<h2>Movimentos do mês (${movimentosDoMes.length})</h2>
<table>
<thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Tipo</th><th class="amount">Valor</th></tr></thead>
<tbody>${linhasMovimentos}</tbody>
</table>
<footer>Relatório gerado em ${escaparHTML(new Date().toLocaleString("pt-PT"))} · Abecassis Finance</footer>
</body>
</html>`;

    const janela = window.open("", "_blank");

    if (!janela) {
        alert("O navegador bloqueou a janela do relatório. Permite janelas de pop-up para esta página e tenta novamente.");
        return;
    }

    janela.document.open();
    janela.document.write(html);
    janela.document.close();
    janela.focus();
}

function atualizarResumoMensal() {
    const campoMes = document.getElementById("selectedMonth");
    if (!campoMes) return;

    const mesSelecionado = campoMes.value || mesAtual();
    const [ano, mes] = mesSelecionado.split("-").map(Number);
    const ultimoDia = new Date(ano, mes, 0).getDate();
    const dataLimite = `${mesSelecionado}-${String(ultimoDia).padStart(2, "0")}`;

    let receitas = 0;
    let despesas = 0;
    let juros = 0;
    let capitalRecuperado = 0;
    let capitalInvestido = 0;

    movimentos.forEach(function(movimento) {
        if (!movimento.data || !movimento.data.startsWith(mesSelecionado)) return;

        const valor = numero(movimento.valor);

        if (movimento.tipo === "receita") receitas += valor;
        if (movimento.tipo === "despesa") despesas += valor;
        if (movimento.tipo === "rendimento_investimento") juros += valor;
        if (movimento.tipo === "capital_recuperado") capitalRecuperado += valor;
        if (movimento.tipo === "investimento") capitalInvestido += valor;
    });

    const saldoFinal = calcularSaldoAte(dataLimite);

    document.getElementById("monthlyIncome").textContent =
        formatoEuro.format(receitas);

    document.getElementById("monthlyExpenses").textContent =
        formatoEuro.format(despesas);

    document.getElementById("monthlyInvestmentInterest").textContent =
        formatoEuro.format(juros);

    document.getElementById("monthlyCapitalRecovered").textContent =
        formatoEuro.format(capitalRecuperado);

    document.getElementById("monthlyInvestedCapital").textContent =
        formatoEuro.format(capitalInvestido);

    document.getElementById("monthlyClosingBalance").textContent =
        formatoEuro.format(saldoFinal);
}

// 17. HISTÓRICO DE MOVIMENTOS

function atualizarHistorico() {
    const lista = document.getElementById("movementsList");
    const filtroMes = document.getElementById("filterMonth").value;
    const filtroCategoria = document.getElementById("filterCategory").value;

    lista.innerHTML = "";

    const filtrados = movimentos
        .map((movimento, indice) => ({ movimento, indice }))
        .filter(function(item) {
            const movimento = item.movimento;

            const mesOK = !filtroMes ||
                (movimento.data && movimento.data.startsWith(filtroMes));

            const categoriaOK = filtroCategoria === "todas" ||
                movimento.categoria === filtroCategoria;

            return mesOK && categoriaOK;
        });

    filtrados.forEach(function(item) {
        const movimento = item.movimento;
        const linha = document.createElement("tr");

        const data = movimento.data
            ? new Date(movimento.data + "T12:00:00").toLocaleDateString("pt-PT")
            : "Sem data";

        const positivo = [
            "receita",
            "capital_recuperado",
            "rendimento_investimento"
        ].includes(movimento.tipo);

        let classe = "movimento-despesa";

        if (positivo) classe = "movimento-receita";
        if (movimento.tipo === "investimento") classe = "movimento-investimento";

        const valores = [
            data,
            movimento.descricao || "",
            movimento.categoria || "",
            nomesTipos[movimento.tipo] || movimento.tipo,
            `${positivo ? "+" : "-"} ${formatoEuro.format(numero(movimento.valor))}`
        ];

        valores.forEach(function(valor, indice) {
            const coluna = document.createElement("td");
            coluna.textContent = valor;

            if (indice === 3 || indice === 4) {
                coluna.classList.add(classe);
            }

            linha.appendChild(coluna);
        });

        const acoes = document.createElement("td");

        const editar = document.createElement("button");
        editar.className = "edit-button";
        editar.dataset.index = item.indice;
        editar.textContent = "Editar";

        const eliminar = document.createElement("button");
        eliminar.className = "delete-button";
        eliminar.dataset.index = item.indice;
        eliminar.textContent = "Eliminar";

        acoes.appendChild(editar);
        acoes.appendChild(eliminar);
        linha.appendChild(acoes);

        lista.appendChild(linha);
    });

    if (filtrados.length === 0) {
        const linha = document.createElement("tr");
        const coluna = document.createElement("td");
        coluna.colSpan = 6;
        coluna.textContent = "Não existem movimentos para esta seleção.";
        coluna.style.textAlign = "center";
        coluna.style.padding = "20px";
        linha.appendChild(coluna);
        lista.appendChild(linha);
    }
}


// 18. EDITAR E ELIMINAR MOVIMENTOS

document.getElementById("movementsList").addEventListener("click", function(event) {
    const botao = event.target;

    if (
        botao.classList.contains("edit-button") ||
        botao.classList.contains("delete-button")
    ) {
        const indice = Number(botao.dataset.index);
        const movimento = movimentos[indice];

        if (!movimento) return;

        if (movimento.investimentoId && movimento.tipo === "investimento") {
            alert("Para alterar o capital inicial, utiliza a edição do investimento.");
            return;
        }

        if (botao.classList.contains("edit-button")) {
            indiceEmEdicao = indice;

            document.getElementById("tipo").value = movimento.tipo;
            atualizarCategorias();

            document.getElementById("descricao").value = movimento.descricao;
            document.getElementById("categoria").value = movimento.categoria;
            document.getElementById("valor").value = movimento.valor;
            document.getElementById("data").value = movimento.data || "";

            document.getElementById("movementModal").classList.remove("hidden");
        }

        if (botao.classList.contains("delete-button")) {
            if (confirm("Tens a certeza de que queres eliminar este movimento?")) {
                if (movimento.investimentoId) {
                    const inv = investimentos.find(i => String(i.id) === String(movimento.investimentoId));
                    if (inv && movimento.tipo === "capital_recuperado") inv.capitalDevolvido = Math.max(0, numero(inv.capitalDevolvido) - numero(movimento.valor));
                    if (inv && movimento.tipo === "rendimento_investimento") inv.rendimentosRecebidos = Math.max(0, numero(inv.rendimentosRecebidos) - numero(movimento.valor));
                }
                movimentos.splice(indice, 1);
                guardarInvestimentos(); guardarMovimentos();
                atualizarTudo();
            }
        }
    }
});


// 19. FORMULÁRIO DE MOVIMENTOS NORMAIS

const movementForm = document.getElementById("movementForm");
const movementModal = document.getElementById("movementModal");

movementForm.addEventListener("submit", function(event) {
    event.preventDefault();

    const tipo = document.getElementById("tipo").value;
    const descricao = document.getElementById("descricao").value.trim();
    const categoria = document.getElementById("categoria").value;
    const valor = numero(document.getElementById("valor").value);
    const data = document.getElementById("data").value;

    if (!descricao || !categoria || valor <= 0 || !data) {
        alert("Preenche todos os campos corretamente.");
        return;
    }

    const anterior = indiceEmEdicao !== null ? movimentos[indiceEmEdicao] : null;
    if (anterior?.investimentoId && tipo !== anterior.tipo) { alert("Não podes alterar o tipo de um recebimento ligado a investimento."); return; }
    const invLigado = anterior?.investimentoId ? investimentos.find(i => String(i.id) === String(anterior.investimentoId)) : null;
    if (invLigado && tipo === "capital_recuperado") {
        const devolvidoNovo = numero(invLigado.capitalDevolvido) - numero(anterior.valor) + valor;
        if (devolvidoNovo > numero(invLigado.capital) + 0.001) { alert("O valor ultrapassa o capital ainda por recuperar."); return; }
        invLigado.capitalDevolvido = Math.max(0, devolvidoNovo);
    }
    if (invLigado && tipo === "rendimento_investimento") invLigado.rendimentosRecebidos = Math.max(0, numero(invLigado.rendimentosRecebidos) - numero(anterior.valor) + valor);
    const novoMovimento = {
        id: anterior?.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        tipo, descricao, categoria, valor, data, investimentoId: anterior?.investimentoId || null
    };

    if (indiceEmEdicao !== null) {
        movimentos[indiceEmEdicao] = novoMovimento;
    } else {
        movimentos.push(novoMovimento);
    }

    indiceEmEdicao = null;

    guardarInvestimentos();
    guardarMovimentos();
    movementForm.reset();
    atualizarCategorias();
    movementModal.classList.add("hidden");

    atualizarTudo();
});


// 20. ABRIR E FECHAR JANELA

document.getElementById("openModal").addEventListener("click", function() {
    indiceEmEdicao = null;
    movementForm.reset();
    atualizarCategorias();
    movementModal.classList.remove("hidden");
});

document.getElementById("closeModal").addEventListener("click", function() {
    indiceEmEdicao = null;
    movementForm.reset();
    atualizarCategorias();
    movementModal.classList.add("hidden");
});


// 21. ORÇAMENTO DE LAZER

function obterLimiteLazer(mes = mesOrcamentoSelecionado) {
    const valor = Number(orcamentosLazer[mes]);
    return Number.isFinite(valor) && valor >= 0 ? valor : 150;
}
function guardarOrcamentosLazer() {
    localStorage.setItem("abecassisOrcamentosLazer", JSON.stringify(orcamentosLazer));
    if (window.abecassisCloudReady && window.guardarOrcamentosLazerNuvem) window.guardarOrcamentosLazerNuvem(orcamentosLazer);
}
function atualizarOrcamentoLazer() {
    const mes = document.getElementById("leisureMonth")?.value || mesOrcamentoSelecionado || mesAtual();
    mesOrcamentoSelecionado = mes;
    const limite = obterLimiteLazer(mes);
    let gasto = 0;
    movimentos.forEach(m => { if (m.tipo === "despesa" && m.categoria === "Lazer" && m.data?.startsWith(mes)) gasto += numero(m.valor); });
    const disponivel = limite - gasto;
    const percentagem = limite > 0 ? gasto / limite * 100 : (gasto > 0 ? 100 : 0);
    document.getElementById("leisureLimit").textContent = formatoEuro.format(limite);
    document.getElementById("leisureSpent").textContent = formatoEuro.format(gasto);
    document.getElementById("leisureRemaining").textContent = formatoEuro.format(disponivel) + " disponíveis";
    document.getElementById("leisurePercentage").textContent = `${percentagem.toFixed(2)}% utilizado`;
    document.getElementById("leisureProgress").style.width = `${Math.min(Math.max(percentagem,0),100)}%`;
    document.getElementById("leisureBudgetAmount").value = limite;
}
const leisureMonth = document.getElementById("leisureMonth");
leisureMonth.value = mesAtual();
leisureMonth.addEventListener("change", atualizarOrcamentoLazer);
document.getElementById("leisureBudgetForm").addEventListener("submit", event => {
    event.preventDefault();
    const mes = leisureMonth.value || mesAtual();
    const valor = Number(document.getElementById("leisureBudgetAmount").value);
    if (!Number.isFinite(valor) || valor < 0) { alert("Indica um limite válido (zero ou superior)."); return; }
    orcamentosLazer[mes] = valor;
    guardarOrcamentosLazer(); atualizarOrcamentoLazer();
    alert(`Limite de lazer de ${mes} guardado.`);
});

// 25. DASHBOARD — PATRIMÓNIO, INDICADORES, GRÁFICOS E MOVIMENTOS RECENTES
let graficoPatrimonio = null;
let graficoInvestimentos = null;

function capitalEmAbertoAte(dataLimite) {
    let aplicado = 0;
    let recuperado = 0;
    movimentos.forEach(m => {
        if (!m.data || m.data > dataLimite) return;
        if (m.tipo === "investimento") aplicado += numero(m.valor);
        if (m.tipo === "capital_recuperado") recuperado += numero(m.valor);
    });
    return Math.max(0, aplicado - recuperado);
}

function atualizarDashboard() {
    const saldo = calcularSaldo();
    const capitalAberto = investimentos.reduce((total, inv) =>
        total + Math.max(0, numero(inv.capital) - numero(inv.capitalDevolvido)), 0);
    const juros = movimentos.reduce((total, m) =>
        total + (m.tipo === "rendimento_investimento" ? numero(m.valor) : 0), 0);
    const despesas = movimentos.reduce((total, m) =>
        total + (m.tipo === "despesa" ? numero(m.valor) : 0), 0);

    document.getElementById("netWorthValue").textContent = formatoEuro.format(saldo + capitalAberto);
    document.getElementById("dashCash").textContent = formatoEuro.format(saldo);
    document.getElementById("dashInvested").textContent = formatoEuro.format(capitalAberto);
    document.getElementById("dashInterest").textContent = formatoEuro.format(juros);
    document.getElementById("dashExpenses").textContent = formatoEuro.format(despesas);

    const recentes = movimentos.slice().sort((a,b) =>
        String(b.data || "").localeCompare(String(a.data || ""))
    ).slice(0,5);
    const lista = document.getElementById("recentMovementsList");
    lista.innerHTML = "";
    if (!recentes.length) {
        lista.innerHTML = '<tr><td colspan="4" class="empty">Ainda não existem movimentos registados.</td></tr>';
    } else {
        recentes.forEach(m => {
            const positivo = ["receita","capital_recuperado","rendimento_investimento"].includes(m.tipo);
            const tr = document.createElement("tr");
            const data = m.data ? new Date(m.data + "T12:00:00").toLocaleDateString("pt-PT") : "—";
            const valor = `${positivo ? "+" : "−"} ${formatoEuro.format(numero(m.valor))}`;
            [data, m.descricao || "—", m.categoria || "—", valor].forEach((v,i) => {
                const td = document.createElement("td");
                td.textContent = v;
                if (i===3) td.classList.add(positivo ? "recent-positive" : "recent-negative");
                tr.appendChild(td);
            });
            lista.appendChild(tr);
        });
    }

    atualizarGraficosDashboard();
}

function atualizarGraficosDashboard() {
    if (typeof Chart === "undefined") return;
    const agora = new Date();
    const meses = [];
    const valoresPatrimonio = [];
    for (let i=5; i>=0; i--) {
        const d = new Date(agora.getFullYear(), agora.getMonth()-i+1, 0);
        const limite = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
        const chave = limite.slice(0,7);
        const nome = d.toLocaleDateString("pt-PT", {month:"short"}).replace(".","");
        meses.push(nome.charAt(0).toUpperCase()+nome.slice(1));
        valoresPatrimonio.push(calcularSaldoAte(limite) + capitalEmAbertoAte(limite));
    }
    const ctxPatrimonio = document.getElementById("patrimonyChart");
    if (ctxPatrimonio) {
        if (graficoPatrimonio) graficoPatrimonio.destroy();
        graficoPatrimonio = new Chart(ctxPatrimonio, {
            type:"line",
            data:{labels:meses,datasets:[{data:valoresPatrimonio,label:"Património",borderColor:"#F87171",backgroundColor:"rgba(248,113,113,.13)",fill:true,tension:.35,pointRadius:3,pointBackgroundColor:"#FCA5A5"}]},
            options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{ticks:{color:"#D6A6AD"},grid:{display:false}},y:{ticks:{color:"#D6A6AD",callback:v=>new Intl.NumberFormat("pt-PT",{notation:"compact",style:"currency",currency:"EUR"}).format(v)},grid:{color:"rgba(252,165,165,.09)"}}}}
        });
    }
    const distribuicao = {};
    investimentos.forEach(inv => {
        const aberto = Math.max(0,numero(inv.capital)-numero(inv.capitalDevolvido));
        if (aberto>0) distribuicao[inv.tipo || "Outros"] = (distribuicao[inv.tipo || "Outros"] || 0)+aberto;
    });
    const ctxInvest = document.getElementById("investmentChart");
    if (ctxInvest) {
        if (graficoInvestimentos) graficoInvestimentos.destroy();
        const labels = Object.keys(distribuicao);
        const dados = Object.values(distribuicao);
        graficoInvestimentos = new Chart(ctxInvest, {
            type:"doughnut",
            data:{labels:labels.length?labels:["Sem investimentos"],datasets:[{data:labels.length?dados:[1],backgroundColor:["#B91C3C","#F87171","#FCA5A5","#8F3550","#D97786","#6B263B"],borderColor:"#241018",borderWidth:3}]},
            options:{responsive:true,maintainAspectRatio:false,cutout:"66%",plugins:{legend:{position:"bottom",labels:{color:"#FCE7EA",padding:14,usePointStyle:true,pointStyle:"circle"}}}}
        });
    }
}

// 26. NAVEGAÇÃO ENTRE SECÇÕES
function abrirPagina(nome) {
    document.querySelectorAll(".page-content [data-page]").forEach(sec => {
        sec.classList.toggle("page-active", sec.dataset.page === nome);
    });
    document.querySelectorAll(".nav-item").forEach(botao => {
        botao.classList.toggle("active", botao.dataset.page === nome);
    });
    window.scrollTo({top:0,behavior:"smooth"});
}

document.querySelectorAll(".nav-item").forEach(botao => {
    botao.addEventListener("click", () => abrirPagina(botao.dataset.page));
});
document.querySelectorAll("[data-go-page]").forEach(botao => {
    botao.addEventListener("click", () => abrirPagina(botao.dataset.goPage));
});

// 22. ATUALIZAR A APLICAÇÃO

function atualizarTudo() {
    guardarMovimentos();
    guardarInvestimentos();
    guardarCategorias();

    atualizarPainel();
    atualizarResumoMensal();
    atualizarHistorico();
    atualizarOrcamentoLazer();
    atualizarListaInvestimentos();
    atualizarResumoInvestimentos();
    atualizarSelecaoRecebimentos();
    atualizarFiltroCategorias();
    atualizarDashboard();
}


// 23. EVENTOS DOS FILTROS E TIPOS

document.getElementById("tipo").addEventListener("change", atualizarCategorias);
document.getElementById("selectedMonth").addEventListener("change", atualizarResumoMensal);

const botaoRelatorio = document.getElementById("generateMonthlyReport");
if (botaoRelatorio) {
    botaoRelatorio.addEventListener("click", gerarRelatorioMensalPDF);
}

document.getElementById("filterMonth").addEventListener("change", atualizarHistorico);
document.getElementById("filterCategory").addEventListener("change", atualizarHistorico);


// 24. INICIALIZAÇÃO APÓS CARREGAR OS DADOS DA CONTA
// O módulo cloud-sync.js chama esta função depois de obter os dados do Supabase.

window.inicializarAppComDados = function() {
    if (window.abecassisOrcamentosNuvem) {
        orcamentosLazer = { ...orcamentosLazer, ...window.abecassisOrcamentosNuvem };
        localStorage.setItem("abecassisOrcamentosLazer", JSON.stringify(orcamentosLazer));
    }
    prepararTiposMovimento();
    migrarInvestimentosAntigos();

    atualizarCategorias();
    atualizarFiltroCategorias();

    document.getElementById("receiptDate").value = dataHoje();
    document.getElementById("selectedMonth").value = mesAtual();

    atualizarTudo();
    abrirPagina("dashboard");

    console.log("Abecassis Finance iniciado.");
    console.log("Saldo disponível:", formatoEuro.format(calcularSaldo()));
};


// 21. SALDO INICIAL — DEFINIÇÃO EDITÁVEL PELO UTILIZADOR
const initialBalanceForm = document.getElementById("initialBalanceForm");
const initialBalanceInput = document.getElementById("initialBalanceInput");
if (initialBalanceForm && initialBalanceInput) {
    initialBalanceInput.value = saldoInicial;
    initialBalanceForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const valor = Number(initialBalanceInput.value);
        if (!Number.isFinite(valor)) {
            alert("Indica um saldo inicial válido.");
            return;
        }
        if (!confirm(`Confirmas o novo saldo inicial de ${formatoEuro.format(valor)}? Os movimentos e investimentos existentes não serão apagados.`)) return;
        window.definirSaldoInicialLocal(valor);
        atualizarTudo();
        if (window.guardarSaldoInicialNuvem) {
            const sucesso = await window.guardarSaldoInicialNuvem(valor);
            if (!sucesso) {
                alert("O saldo foi actualizado neste navegador, mas não foi possível confirmar a sincronização na nuvem. Verifica a ligação antes de usar outro dispositivo.");
                return;
            }
        }
        alert("Saldo inicial actualizado e sincronizado.");
    });
}
