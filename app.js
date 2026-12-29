
const SUPABASE_URL = "https://taangabvtzpehpsalish.supabase.co";
const SUPABASE_KEY = "sb_publishable_wKhczy1824N72zafoUEgqA_VwVX7QbG";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const login = document.getElementById("login");
const app = document.getElementById("app");
const message = document.getElementById("message");

function showApp(active) {
  login.hidden = active;
  app.hidden = !active;
}

async function checkSession() {
  const { data, error } = await db.auth.getSession();

  if (error) {
    message.textContent = error.message;
    return;
  }

  showApp(!!data.session);
}

document.getElementById("signup").onclick = async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  message.textContent = "Creando cuenta...";

  const { data, error } = await db.auth.signUp({
    email,
    password
  });

  if (error) {
    message.textContent = error.message;
    return;
  }

  message.textContent = "Revisa tu correo para confirmar tu cuenta.";

  if (data.session) {
    showApp(true);
  }
};

document.getElementById("signin").onclick = async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  message.textContent = "Iniciando sesión...";

  const { error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    message.textContent = error.message;
    return;
  }

  message.textContent = "¡Bienvenido!";
  showApp(true);
};

document.getElementById("logout").onclick = async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    message.textContent = error.message;
    return;
  }

  showApp(false);
};

document.getElementById("searchButton").onclick = async () => {
  const username = document
    .getElementById("searchUsername")
    .value.trim();

  const results = document.getElementById("searchResults");

  results.textContent = "Buscando...";

  if (!username) {
    results.textContent = "Escribe un nombre.";
    return;
  }

  const { data: current } = await db.auth.getUser();

  const { data, error } = await db
    .from("profiles")
    .select("id, username, display_name")
    .ilike("username", `%${username}%`)
    .limit(10);

  if (error) {
    results.textContent = error.message;
    return;
  }

  const users = data.filter(
    user => user.id !== current.user?.id
  );

  results.innerHTML = "";

  if (!users.length) {
    results.textContent = "No se encontraron usuarios.";
    return;
  }

  users.forEach(user => {
    const item = document.createElement("p");
    item.textContent = user.display_name || user.username;
    results.appendChild(item);
  });
};

checkSession();
