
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

  const username = document
  .getElementById("username")
  .value.trim()
  .toLowerCase();

if (!/^[a-z0-9_]{3,20}$/.test(username)) {
  message.textContent =
    "Usa entre 3 y 20 caracteres: letras, números o guion bajo.";
  return;
}

const { data, error } = await db.auth.signUp({
  email,
  password,
  options: {
    data: {
      username: username,
      display_name: username
    }
  }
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
  const item = document.createElement("div");
  item.style.padding = "12px";
  item.style.margin = "8px 0";
  item.style.background = "#352047";
  item.style.borderRadius = "10px";

  const name = document.createElement("span");
  name.textContent = user.display_name || user.username;

  const button = document.createElement("button");
  button.textContent = "Enviar mensaje";

  button.onclick = async () => {
    button.disabled = true;
    button.textContent = "Abriendo chat...";

    const { data, error } = await db.rpc(
      "create_private_chat",
      { target_user_id: user.id }
    );

    if (error) {
      button.disabled = false;
      button.textContent = "Enviar mensaje";
      alert(error.message);
      return;
    }

    openChat(data, user);
  };

  item.appendChild(name);
  item.appendChild(button);
  results.appendChild(item);
});async function openChat(conversationId, user) {
  const area = document.getElementById("chat-area");

  area.innerHTML = "";

  const title = document.createElement("h3");
  title.textContent = user.display_name || user.username;

  const messages = document.createElement("div");
  messages.id = "chatMessages";

  const input = document.createElement("input");
  input.id = "chatInput";
  input.placeholder = "Escribe un mensaje...";

  const send = document.createElement("button");
  send.textContent = "Enviar";

  area.append(title, messages, input, send);

  async function loadMessages() {
    const { data, error } = await db
      .from("messages")
      .select("id, sender_id, content, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at");

    if (error) {
      messages.textContent = error.message;
      return;
    }

    messages.innerHTML = "";

    data.forEach(msg => {
      const p = document.createElement("p");
      p.textContent = msg.content;
      messages.appendChild(p);
    });
  }

  send.onclick = async () => {
    const content = input.value.trim();

    if (!content) return;

    send.disabled = true;

    const { data: current } = await db.auth.getUser();

    const { error } = await db.from("messages").insert({
      conversation_id: conversationId,
      sender_id: current.user.id,
      content
    });

    send.disabled = false;

    if (error) {
      alert(error.message);
      return;
    }

    input.value = "";
    await loadMessages();
  };

  await loadMessages();

  db.channel("chat-" + conversationId)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: "conversation_id=eq." + conversationId
      },
      loadMessages
    )
    .subscribe();
}
};

checkSession();
