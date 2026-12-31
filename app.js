const SUPABASE_URL = "https://taangabvtzpehpsalish.supabase.co";
const SUPABASE_KEY = "sb_publishable_wKhczy1824N72zafoUEgqA_VwVX7QbG";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const login = document.getElementById("login");
const app = document.getElementById("app");
const message = document.getElementById("message");
const conversationList = document.getElementById("conversationList");
const chatArea = document.getElementById("chat-area");
const searchResults = document.getElementById("searchResults");

let currentUser = null;
let activeConversationId = null;
let activeRealtimeChannel = null;
let listRealtimeChannel = null;
let nicknameMap = new Map();

function showApp(active) {
  login.hidden = active;
  app.hidden = !active;
}

function initials(name) {
  return (name || "?").trim().slice(0, 2).toUpperCase();
}

function profileName(profile) {
  const display = (profile?.display_name || "").trim();
  if (display && display.toLowerCase() !== "usuario de 5 peso") return display;
  return profile?.username || "Usuario";
}

function avatar(name, extraClass = "", avatarUrl = null) {
  const el = document.createElement("div");
  el.className = "avatar " + extraClass;
  if (avatarUrl) {
    const img = document.createElement("img");
    img.src = avatarUrl;
    img.alt = name || "Foto de perfil";
    img.loading = "lazy";
    img.onerror = () => {
      el.textContent = initials(name);
      img.remove();
    };
    el.append(img);
  } else {
    el.textContent = initials(name);
  }
  return el;
}

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return date.toLocaleTimeString("es-DO", { hour: "2-digit", minute: "2-digit" });
}

function formatDay(value) {
  if (!value) return "";
  const date = new Date(value);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return formatTime(value);
  return date.toLocaleDateString("es-DO", { day: "2-digit", month: "2-digit" });
}

async function checkSession() {
  const { data, error } = await db.auth.getSession();
  if (error) {
    message.textContent = error.message;
    return;
  }
  if (data.session) {
    currentUser = data.session.user;
    showApp(true);
    await loadConversations();
    subscribeToConversationList();
  } else {
    showApp(false);
  }
}

document.getElementById("signup").onclick = async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const username = document.getElementById("username").value.trim().toLowerCase();

  message.textContent = "Creando cuenta...";
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    message.textContent = "Usa entre 3 y 20 caracteres: letras, números o guion bajo.";
    return;
  }
  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: { data: { username, display_name: username } }
  });
  if (error) {
    message.textContent = error.message;
    return;
  }
  message.textContent = "Revisa tu correo para confirmar tu cuenta.";
  if (data.session) {
    currentUser = data.session.user;
    showApp(true);
    await loadConversations();
    subscribeToConversationList();
  }
};

document.getElementById("signin").onclick = async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  message.textContent = "Iniciando sesión...";
  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error) {
    message.textContent = error.message;
    return;
  }
  currentUser = data.user;
  message.textContent = "";
  showApp(true);
  await loadConversations();
  subscribeToConversationList();
};

document.getElementById("logout").onclick = async () => {
  if (activeRealtimeChannel) await db.removeChannel(activeRealtimeChannel);
  if (listRealtimeChannel) await db.removeChannel(listRealtimeChannel);
  const { error } = await db.auth.signOut();
  if (error) {
    message.textContent = error.message;
    return;
  }
  currentUser = null;
  activeConversationId = null;
  showApp(false);
};

async function loadConversations() {
  if (!currentUser) return;
  conversationList.innerHTML = '<div class="empty-list">Cargando conversaciones...</div>';

  const { data: memberships, error } = await db
    .from("conversation_members")
    .select("conversation_id,user_id")
    .eq("user_id", currentUser.id);

  if (error) {
    conversationList.textContent = "No se pudieron cargar los chats: " + error.message;
    return;
  }
  if (!memberships || memberships.length === 0) {
    conversationList.innerHTML = '<div class="empty-list">Todavía no tienes conversaciones. Busca a alguien para empezar.</div>';
    document.getElementById("chatCount").textContent = "0";
    return;
  }

  const ids = [...new Set(memberships.map(row => row.conversation_id))];
  const { data: allMembers, error: membersError } = await db
    .from("conversation_members")
    .select("conversation_id,user_id")
    .in("conversation_id", ids);

  if (membersError) {
    conversationList.textContent = "No se pudieron cargar los participantes: " + membersError.message;
    return;
  }

  const otherIds = [...new Set((allMembers || [])
    .filter(row => row.user_id !== currentUser.id)
    .map(row => row.user_id))];

  const { data: profiles, error: profilesError } = await db
    .from("profiles")
    .select("id,username,display_name,avatar_url")
    .in("id", otherIds);

  if (profilesError) {
    conversationList.textContent = "No se pudieron cargar los perfiles: " + profilesError.message;
    return;
  }

  const profileMap = new Map((profiles || []).map(profile => [profile.id, profile]));
  const { data: nicknames, error: nicknameError } = await db
    .from("contact_nicknames")
    .select("contact_id,nickname")
    .eq("owner_id", currentUser.id);
  if (nicknameError) {
    conversationList.textContent = "No se pudieron cargar tus apodos: " + nicknameError.message;
    return;
  }
  nicknameMap = new Map((nicknames || []).map(row => [row.contact_id, row.nickname]));
  const chats = await Promise.all(ids.map(async conversationId => {
    const participant = (allMembers || []).find(row =>
      row.conversation_id === conversationId && row.user_id !== currentUser.id
    );
    const profile = participant ? profileMap.get(participant.user_id) : null;
    const { data: latest } = await db
      .from("messages")
      .select("content,created_at,sender_id")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return {
      id: conversationId,
      profile: profile || { username: "Usuario", display_name: "Usuario" },
      latest
    };
  }));

  chats.sort((a, b) => new Date(b.latest?.created_at || 0) - new Date(a.latest?.created_at || 0));
  conversationList.innerHTML = "";
  document.getElementById("chatCount").textContent = String(chats.length);

  chats.forEach(chat => {
    const name = nicknameMap.get(chat.profile.id) || profileName(chat.profile);
    const item = document.createElement("button");
    item.type = "button";
    item.className = "conversation-item" + (chat.id === activeConversationId ? " active" : "");
    item.onclick = () => openChat(chat.id, chat.profile);

    const details = document.createElement("span");
    details.className = "conversation-details";
    const title = document.createElement("strong");
    title.textContent = name;
    const preview = document.createElement("span");
    preview.className = "conversation-preview";
    preview.textContent = chat.latest
      ? (chat.latest.sender_id === currentUser.id ? "Tú: " : "") + chat.latest.content
      : "Conversación nueva";
    details.append(title, preview);

    const meta = document.createElement("span");
    meta.className = "conversation-meta";
    const time = document.createElement("small");
    time.textContent = formatDay(chat.latest?.created_at);
    meta.append(time);
    item.append(avatar(name, "", chat.profile.avatar_url), details, meta);
    conversationList.append(item);
  });
}

function subscribeToConversationList() {
  if (listRealtimeChannel) db.removeChannel(listRealtimeChannel);
  listRealtimeChannel = db.channel("conversation-list-" + currentUser.id)
    .on("postgres_changes", {
      event: "INSERT", schema: "public", table: "messages"
    }, () => loadConversations())
    .subscribe();
}


const profilePanel = document.getElementById("profilePanel");
const profileForm = document.getElementById("profileForm");
const profileMessage = document.getElementById("profileMessage");
const profilePhoto = document.getElementById("profilePhoto");
const profilePreview = document.getElementById("profilePreview");
let savedAvatarUrl = "";

document.getElementById("openProfile").onclick = async () => {
  profilePanel.hidden = false;
  profileMessage.textContent = "Cargando perfil...";
  const { data, error } = await db.from("profiles")
    .select("username,display_name,bio,avatar_url")
    .eq("id", currentUser.id)
    .maybeSingle();
  if (error) {
    profileMessage.textContent = "No se pudo cargar: " + error.message;
    return;
  }
  const profile = data || {};
  document.getElementById("profileUsername").textContent = "@" + (profile.username || currentUser.email || "usuario");
  document.getElementById("profileDisplayName").value = profile.display_name || "";
  document.getElementById("profileBio").value = profile.bio || "";
  savedAvatarUrl = profile.avatar_url || "";
  profilePreview.src = savedAvatarUrl;
  profilePreview.hidden = !savedAvatarUrl;
  profileMessage.textContent = "";
};

document.getElementById("closeProfile").onclick = () => {
  profilePanel.hidden = true;
  profilePhoto.value = "";
  profileMessage.textContent = "";
};

profilePhoto.onchange = () => {
  const file = profilePhoto.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    profileMessage.textContent = "Selecciona un archivo de imagen.";
    profilePhoto.value = "";
    return;
  }
  if (file.size > 3 * 1024 * 1024) {
    profileMessage.textContent = "La foto debe pesar 3 MB o menos.";
    profilePhoto.value = "";
    return;
  }
  profilePreview.src = URL.createObjectURL(file);
  profilePreview.hidden = false;
  profileMessage.textContent = "";
};

profileForm.onsubmit = async event => {
  event.preventDefault();
  const display_name = document.getElementById("profileDisplayName").value.trim();
  const bio = document.getElementById("profileBio").value.trim();
  if (!display_name || display_name.length > 40) {
    profileMessage.textContent = "El nombre debe tener entre 1 y 40 caracteres.";
    return;
  }
  if (bio.length > 160) {
    profileMessage.textContent = "La biografía no puede superar 160 caracteres.";
    return;
  }
  const saveButton = document.getElementById("saveProfile");
  saveButton.disabled = true;
  profileMessage.textContent = "Guardando perfil...";
  let avatar_url = savedAvatarUrl;
  const file = profilePhoto.files?.[0];
  try {
    if (file) {
      const extension = file.type === "image/png" ? "png"
        : file.type === "image/webp" ? "webp"
        : file.type === "image/gif" ? "gif" : "jpg";
      const path = currentUser.id + "/avatar-" + Date.now() + "." + extension;
      const { error: uploadError } = await db.storage.from("profile-photos")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (uploadError) throw uploadError;
      const { data: publicData } = db.storage.from("profile-photos").getPublicUrl(path);
      avatar_url = publicData.publicUrl;
    }
    const { error } = await db.from("profiles").update({
      display_name,
      bio,
      avatar_url
    }).eq("id", currentUser.id);
    if (error) throw error;
    savedAvatarUrl = avatar_url;
    profileMessage.textContent = "Perfil guardado correctamente.";
    profilePhoto.value = "";
    await loadConversations();
  } catch (error) {
    profileMessage.textContent = "No se pudo guardar: " + error.message;
  } finally {
    saveButton.disabled = false;
  }
};

document.getElementById("refreshChats").onclick = loadConversations;

document.getElementById("searchButton").onclick = async () => {
  const username = document.getElementById("searchUsername").value.trim();
  searchResults.innerHTML = "";
  if (!username) {
    searchResults.textContent = "Escribe un nombre de usuario.";
    return;
  }
  searchResults.textContent = "Buscando...";
  const { data, error } = await db
    .from("profiles")
    .select("id,username,display_name")
    .ilike("username", "%" + username + "%")
    .limit(10);
  if (error) {
    searchResults.textContent = error.message;
    return;
  }
  const users = (data || []).filter(user => user.id !== currentUser?.id);
  searchResults.innerHTML = "";
  if (!users.length) {
    searchResults.textContent = "No se encontraron usuarios.";
    return;
  }
  users.forEach(user => {
    const item = document.createElement("div");
    item.className = "search-result-item";
    const name = profileName(user);
    item.append(avatar(name, "", user.avatar_url));
    const label = document.createElement("span");
    label.className = "search-result-name";
    label.textContent = "@" + user.username;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Mensaje";
    button.onclick = async () => {
      button.disabled = true;
      button.textContent = "Abriendo...";
      const { data: conversationId, error: createError } = await db.rpc(
        "create_private_chat", { target_user_id: user.id }
      );
      if (createError) {
        button.disabled = false;
        button.textContent = "Mensaje";
        searchResults.append(" " + createError.message);
        return;
      }
      searchResults.innerHTML = "";
      document.getElementById("searchUsername").value = "";
      await loadConversations();
      await openChat(conversationId, user);
    };
    item.append(label, button);
    searchResults.append(item);
  });
};

async function openChat(conversationId, user) {
  activeConversationId = conversationId;
  await loadConversations();

  const name = nicknameMap.get(user.id) || profileName(user);
  chatArea.innerHTML = "";

  app.classList.add("mobile-chat-open");
  document.body.classList.add("chat-focused");
  const head = document.createElement("div");
  head.className = "chat-header";
  const backButton = document.createElement("button");
  backButton.type = "button";
  backButton.className = "mobile-back-button";
  backButton.textContent = "←";
  backButton.setAttribute("aria-label", "Volver a conversaciones");
  backButton.onclick = () => {
    app.classList.remove("mobile-chat-open");
    document.body.classList.remove("chat-focused");
  };
  head.append(backButton);
  const identity = document.createElement("div");
  identity.className = "chat-identity";
  identity.append(avatar(name, "large", user.avatar_url));
  const text = document.createElement("div");
  const title = document.createElement("h2");
  title.textContent = name;
  const status = document.createElement("span");
  status.className = "chat-status";
  status.innerHTML = '<span class="online-dot"></span> Conversación';
  text.append(title, status);
  identity.append(text);
  head.append(identity);
  const nicknameButton = document.createElement("button");
  nicknameButton.type = "button";
  nicknameButton.className = "nickname-button";
  nicknameButton.textContent = "Cambiar apodo";
  nicknameButton.onclick = async () => {
    const currentNickname = nicknameMap.get(user.id) || "";
    const answer = window.prompt(
      "Escribe cómo quieres guardar a esta persona. Déjalo vacío para quitar el apodo.",
      currentNickname
    );
    if (answer === null) return;
    const nickname = answer.trim();
    if (nickname.length > 40) {
      alert("El apodo no puede tener más de 40 caracteres.");
      return;
    }
    nicknameButton.disabled = true;
    let result;
    if (nickname) {
      result = await db.from("contact_nicknames").upsert({
        owner_id: currentUser.id,
        contact_id: user.id,
        nickname
      }, { onConflict: "owner_id,contact_id" });
    } else {
      result = await db.from("contact_nicknames")
        .delete()
        .eq("owner_id", currentUser.id)
        .eq("contact_id", user.id);
    }
    nicknameButton.disabled = false;
    if (result.error) {
      alert("No se pudo guardar el apodo: " + result.error.message);
      return;
    }
    if (nickname) nicknameMap.set(user.id, nickname);
    else nicknameMap.delete(user.id);
    await loadConversations();
    await openChat(conversationId, user);
  };
  head.append(nicknameButton);

  const messages = document.createElement("div");
  messages.id = "chatMessages";
  messages.className = "chat-messages";
  const composer = document.createElement("div");
  composer.className = "message-composer";
  const input = document.createElement("input");
  input.id = "chatInput";
  input.placeholder = "Escribe un mensaje...";
  input.autocomplete = "off";
  input.addEventListener("focus", () => {
    document.body.classList.add("keyboard-open");
    setTimeout(() => {
      input.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 250);
  });
  input.addEventListener("blur", () => document.body.classList.remove("keyboard-open"));
  const send = document.createElement("button");
  send.type = "button";
  send.className = "send-button";
  send.textContent = "Enviar";
  composer.append(input, send);
  chatArea.append(head, messages, composer);

  async function loadMessages() {
    const { data, error } = await db
      .from("messages")
      .select("id,sender_id,content,created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });
    if (error) {
      messages.textContent = "Error cargando mensajes: " + error.message;
      return;
    }
    messages.innerHTML = "";
    if (!data || data.length === 0) {
      const empty = document.createElement("div");
      empty.className = "chat-empty";
      empty.textContent = "Esta conversación está lista. Envía el primer mensaje.";
      messages.append(empty);
      return;
    }
    data.forEach(msg => {
      const wrap = document.createElement("div");
      wrap.className = "message-row " + (msg.sender_id === currentUser.id ? "sent" : "received");
      const bubble = document.createElement("div");
      bubble.className = "message-bubble";
      const content = document.createElement("p");
      content.textContent = msg.content;
      const stamp = document.createElement("small");
      stamp.textContent = formatTime(msg.created_at);
      bubble.append(content, stamp);
      wrap.append(bubble);
      messages.append(wrap);
    });
    messages.scrollTop = messages.scrollHeight;
  }

  async function sendMessage() {
    const content = input.value.trim();
    if (!content || send.disabled) return;
    send.disabled = true;
    const { error } = await db.from("messages").insert({
      conversation_id: conversationId,
      sender_id: currentUser.id,
      content
    });
    send.disabled = false;
    if (error) {
      alert(error.message);
      return;
    }
    input.value = "";
    await loadMessages();
    await loadConversations();
    input.focus();
  }

  send.onclick = sendMessage;
  input.addEventListener("keydown", event => {
    if (event.key === "Enter") sendMessage();
  });

  if (activeRealtimeChannel) await db.removeChannel(activeRealtimeChannel);
  activeRealtimeChannel = db.channel("chat-" + conversationId)
    .on("postgres_changes", {
      event: "INSERT", schema: "public", table: "messages",
      filter: "conversation_id=eq." + conversationId
    }, async () => {
      await loadMessages();
      await loadConversations();
    })
    .subscribe();

  await loadMessages();
}

function updateVisibleViewport() {
  const height = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  document.documentElement.style.setProperty("--visible-height", height + "px");
}
updateVisibleViewport();
window.addEventListener("resize", updateVisibleViewport);
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", updateVisibleViewport);
  window.visualViewport.addEventListener("scroll", updateVisibleViewport);
}

checkSession();
