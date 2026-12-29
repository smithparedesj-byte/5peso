
const SUPABASE_URL = "https://taangabvtzpehpsalish.supabase.co";

// Pega aquí tu clave sb_publishable de Supabase.
const SUPABASE_KEY = "sb_publishable_wKhczy1824N72zafoUEgqA_VwVX7QbG";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const login = document.getElementById("login");
const app = document.getElementById("app");
const message = document.getElementById("message");

async function checkSession() {
  const { data } = await db.auth.getSession();
  showApp(!!data.session);
}

function showApp(active) {
  login.hidden = active;
  app.hidden = !active;
}

document.getElementById("signup").onclick = async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  const { data, error } = await db.auth.signUp({
    email,
    password
  });

  message.textContent = error
    ? error.message
    : "Revisa tu correo para confirmar tu cuenta.";
};

document.getElementById("signin").onclick = async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  const { data, error } = await db.auth.signInWithPassword({
    email,
    password
  });

  message.textContent = error
    ? error.message
    : "¡Bienvenido a 5 PESO!";

  if (!error) showApp(true);
};

document.getElementById("logout").onclick = async () => {
  await db.auth.signOut();
  showApp(false);
};

checkSession();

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

  const { data, error } = await db
    .from("profiles")
    .select("id, username, display_name")
    .ilike("username", `%${username}%`)
    .limit(10);

  if (error) {
    results.textContent = "Error: " + error.message;
    return;
  }

  const users = data.filter(
    user => user.id !== (await db.auth.getUser()).data.user?.id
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
