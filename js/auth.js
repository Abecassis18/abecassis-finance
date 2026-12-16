// =====================================
// ABECASSIS FINANCE — AUTENTICAÇÃO
// Supabase Auth (não colocar aqui chaves secretas)
// =====================================

const SUPABASE_URL = "https://xkkopvsjanwawhknuenc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_194-AElK0XgzwhmYHnzVGg_Q3lMW7Ae";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);
window.supabaseClient = supabaseClient;

let ultimoUtilizadorNotificado = null;
function publicarEstadoSessao(sessao) {
    const user = sessao?.user || null;
    mostrarAplicacao(sessao);

    if (user && user.id !== ultimoUtilizadorNotificado) {
        ultimoUtilizadorNotificado = user.id;
        window.dispatchEvent(new CustomEvent("abecassis:authenticated", {
            detail: { user }
        }));
    } else if (!user) {
        ultimoUtilizadorNotificado = null;
    }
}

const authScreen = document.getElementById("authScreen");
const appShell = document.getElementById("appShell");
const authForm = document.getElementById("authForm");
const authEmail = document.getElementById("authEmail");
const authPassword = document.getElementById("authPassword");
const authMessage = document.getElementById("authMessage");
const signInButton = document.getElementById("signInButton");
const signUpButton = document.getElementById("signUpButton");
const signOutButton = document.getElementById("signOutButton");

function mostrarMensagem(texto, erro = false) {
    authMessage.textContent = texto;
    authMessage.classList.toggle("is-error", erro);
}

function mostrarAplicacao(sessao) {
    const autenticado = Boolean(sessao?.user);
    authScreen.hidden = autenticado;
    appShell.hidden = !autenticado;
}

function credenciaisValidas() {
    const email = authEmail.value.trim();
    const password = authPassword.value;

    if (!email || !password) {
        mostrarMensagem("Preenche o e-mail e a palavra-passe.", true);
        return null;
    }

    if (password.length < 6) {
        mostrarMensagem("A palavra-passe deve ter pelo menos 6 caracteres.", true);
        return null;
    }

    return { email, password };
}

signInButton.addEventListener("click", async (event) => {
    event.preventDefault();
    const dados = credenciaisValidas();
    if (!dados) return;

    signInButton.disabled = true;
    signUpButton.disabled = true;
    mostrarMensagem("A iniciar sessão...");

    const { data, error } = await supabaseClient.auth.signInWithPassword(dados);

    signInButton.disabled = false;
    signUpButton.disabled = false;

    if (error) {
        mostrarMensagem(error.message, true);
        return;
    }

    publicarEstadoSessao(data.session);
}
);

signUpButton.addEventListener("click", async () => {
    const dados = credenciaisValidas();
    if (!dados) return;

    signInButton.disabled = true;
    signUpButton.disabled = true;
    mostrarMensagem("A criar a tua conta...");

    const { data, error } = await supabaseClient.auth.signUp(dados);

    signInButton.disabled = false;
    signUpButton.disabled = false;

    if (error) {
        mostrarMensagem(error.message, true);
        return;
    }

    if (data.session) {
        publicarEstadoSessao(data.session);
        return;
    }

    mostrarMensagem("Conta criada! Confirma o teu e-mail através da mensagem enviada pelo Supabase e depois inicia sessão.");
});

authForm.addEventListener("submit", (event) => {
    event.preventDefault();
    signInButton.click();
});

signOutButton.addEventListener("click", async () => {
    signOutButton.disabled = true;
    const { error } = await supabaseClient.auth.signOut();
    signOutButton.disabled = false;

    if (error) {
        alert("Não foi possível terminar a sessão: " + error.message);
    }
});

supabaseClient.auth.onAuthStateChange((_event, session) => {
    publicarEstadoSessao(session);
});

(async function iniciarAutenticacao() {
    mostrarMensagem("A verificar a sessão...");
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
        console.warn("Sessão local inválida ou expirada; será necessário iniciar sessão novamente:", error);
        // Limpa apenas a sessão guardada neste navegador; não apaga dados financeiros na nuvem.
        await supabaseClient.auth.signOut({ scope: "local" });
        mostrarMensagem("A sessão expirou. Inicia sessão novamente para sincronizar os teus dados.", true);
        mostrarAplicacao(null);
        return;
    }

    publicarEstadoSessao(data.session);
})();
