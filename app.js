const APP_VERSION = "__APP_VERSION__"; // Se sustituye durante la compilación Android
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
let notificationChannel = null;
const notificationsButton = document.getElementById("notificationsButton");
const notificationsPanel = document.getElementById("notificationsPanel");
const notificationsList = document.getElementById("notificationsList");
const notificationBadge = document.getElementById("notificationBadge");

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


/* Estados de 5 PESO: publicaciones que caducan en 24 horas */
const storiesList = document.getElementById("storiesList");
const storyForm = document.getElementById("storyForm");
const storyText = document.getElementById("storyText");
const storyPhoto = document.getElementById("storyPhoto");
const storyMessage = document.getElementById("storyMessage");

document.getElementById("addStory").onclick = () => {
  storyForm.hidden = !storyForm.hidden;
  if (!storyForm.hidden) storyText.focus();
};
document.getElementById("cancelStory").onclick = () => {
  storyForm.reset();
  storyForm.hidden = true;
  storyMessage.textContent = "";
};

async function loadStories() {
  if (!currentUser || !storiesList) return;
  storiesList.innerHTML = '<p class="stories-empty">Cargando estados...</p>';
  const { data, error } = await db.from("stories")
    .select("id,user_id,content,media_path,created_at,expires_at")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) {
    storiesList.textContent = "No se pudieron cargar los estados: " + error.message;
    return;
  }
  const rows = data || [];
  const userIds = [...new Set(rows.map(row => row.user_id))];
  let profiles = [];
  if (userIds.length) {
    const result = await db.from("profiles")
      .select("id,username,display_name,avatar_url")
      .in("id", userIds);
    if (result.error) {
      storiesList.textContent = "No se pudieron cargar los perfiles: " + result.error.message;
      return;
    }
    profiles = result.data || [];
  }
  const profileMap = new Map(profiles.map(profile => [profile.id, profile]));
  storiesList.innerHTML = "";
  if (!rows.length) {
    storiesList.innerHTML = '<p class="stories-empty">Todavía no hay estados. ¡Publica el primero!</p>';
    return;
  }
  rows.forEach(story => {
    const profile = profileMap.get(story.user_id) || {};
    const name = story.user_id === currentUser.id ? "Mi estado" : profileName(profile);
    const item = document.createElement("div");
    item.className = "story-item";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "story-open";
    const photo = avatar(name, "story-avatar", profile.avatar_url);
    const info = document.createElement("span");
    info.className = "story-info";
    const title = document.createElement("strong");
    title.textContent = name;
    const preview = document.createElement("small");
    preview.textContent = story.media_path ? (story.content || "📷 Foto") : (story.content || "Estado");
    const time = document.createElement("small");
    const remaining = Math.max(0, 24 - Math.floor((Date.now() - new Date(story.created_at).getTime()) / 3600000));
    time.textContent = "Hace " + Math.max(0, Math.floor((Date.now() - new Date(story.created_at).getTime()) / 3600000)) + " h · " + remaining + " h restantes";
    info.append(title, preview, time);
    open.append(photo, info);
    open.onclick = async () => {
      if (story.media_path) {
        const { data: signed, error: signedError } = await db.storage.from("story-photos").createSignedUrl(story.media_path, 300);
        if (signedError) {
          alert("No se pudo abrir la foto: " + signedError.message);
          return;
        }
        window.open(signed.signedUrl, "_blank", "noopener");
      } else {
        alert(name + "\n\n" + (story.content || ""));
      }
    };
    item.append(open);
    if (story.user_id === currentUser.id) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "story-delete";
      remove.textContent = "×";
      remove.title = "Eliminar estado";
      remove.onclick = async () => {
        if (!confirm("¿Eliminar este estado?")) return;
        const { error: deleteError } = await db.from("stories").delete().eq("id", story.id);
        if (deleteError) alert("No se pudo eliminar: " + deleteError.message);
        else {
          if (story.media_path) await db.storage.from("story-photos").remove([story.media_path]);
          await loadStories();
        }
      };
      item.append(remove);
    }
    storiesList.append(item);
  });
}

storyForm.onsubmit = async event => {
  event.preventDefault();
  if (!currentUser) return;
  const content = storyText.value.trim();
  const file = storyPhoto.files?.[0];
  if (!content && !file) {
    storyMessage.textContent = "Escribe algo o selecciona una foto.";
    return;
  }
  if (content.length > 500) {
    storyMessage.textContent = "El texto no puede superar 500 caracteres.";
    return;
  }
  if (file && (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024)) {
    storyMessage.textContent = "Selecciona una imagen válida de máximo 5 MB.";
    return;
  }
  const publish = document.getElementById("publishStory");
  publish.disabled = true;
  storyMessage.textContent = "Publicando estado...";
  let media_path = null;
  try {
    if (file) {
      const extension = file.type === "image/png" ? "png"
        : file.type === "image/webp" ? "webp"
        : file.type === "image/gif" ? "gif" : "jpg";
      media_path = currentUser.id + "/" + crypto.randomUUID() + "." + extension;
      const { error: uploadError } = await db.storage.from("story-photos")
        .upload(media_path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
    }
    const { error } = await db.from("stories").insert({
      user_id: currentUser.id,
      content: content || null,
      media_path
    });
    if (error) {
      if (media_path) await db.storage.from("story-photos").remove([media_path]);
      throw error;
    }
    storyForm.reset();
    storyForm.hidden = true;
    storyMessage.textContent = "";
    await loadStories();
  } catch (error) {
    storyMessage.textContent = "No se pudo publicar: " + error.message;
  } finally {
    publish.disabled = false;
  }
};

/* Centro de notificaciones de 5 PESO */
function toggleNotifications(force) {
  const open = typeof force === "boolean" ? force : notificationsPanel.hidden;
  notificationsPanel.hidden = !open;
  notificationsButton.setAttribute("aria-expanded", String(open));
  if (open) loadNotifications();
}

notificationsButton.onclick = () => toggleNotifications();
document.getElementById("closeNotifications").onclick = () => toggleNotifications(false);

async function loadNotifications() {
  if (!currentUser || !notificationsList) return;
  notificationsList.innerHTML = '<p class="notifications-empty">Cargando...</p>';
  const { data, error } = await db.from("notifications")
    .select("id,actor_id,type,conversation_id,message_id,is_read,created_at")
    .eq("recipient_id", currentUser.id)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) {
    notificationsList.textContent = "No se pudieron cargar: " + error.message;
    return;
  }
  const rows = data || [];
  const unread = rows.filter(row => !row.is_read).length;
  notificationBadge.textContent = unread > 99 ? "99+" : String(unread);
  notificationBadge.hidden = unread === 0;
  if (!rows.length) {
    notificationsList.innerHTML = '<p class="notifications-empty">No tienes notificaciones.</p>';
    return;
  }
  const actorIds = [...new Set(rows.map(row => row.actor_id).filter(Boolean))];
  let profileMap = new Map();
  if (actorIds.length) {
    const { data: profiles, error: profileError } = await db.from("profiles")
      .select("id,username,display_name,avatar_url").in("id", actorIds);
    if (profileError) {
      notificationsList.textContent = "No se pudieron cargar los perfiles: " + profileError.message;
      return;
    }
    profileMap = new Map((profiles || []).map(profile => [profile.id, profile]));
  }
  notificationsList.innerHTML = "";
  rows.forEach(row => {
    const profile = profileMap.get(row.actor_id) || {};
    const name = profileName(profile);
    const item = document.createElement("button");
    item.type = "button";
    item.className = "notification-item" + (row.is_read ? "" : " unread");
    const copy = document.createElement("span");
    copy.className = "notification-copy";
    const title = document.createElement("strong");
    title.textContent = name;
    const detail = document.createElement("small");
    detail.textContent = row.type === "message" ? "Te envió un mensaje" : "Tienes una notificación nueva";
    const time = document.createElement("small");
    time.textContent = new Date(row.created_at).toLocaleString("es-DO", {
      day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"
    });
    copy.append(title, detail, time);
    item.append(avatar(name, "notification-avatar", profile.avatar_url), copy);
    item.onclick = async () => {
      if (!row.is_read) {
        const { error: updateError } = await db.from("notifications")
          .update({ is_read: true }).eq("id", row.id).eq("recipient_id", currentUser.id);
        if (updateError) {
          alert("No se pudo marcar como leída: " + updateError.message);
          return;
        }
      }
      await loadNotifications();
      toggleNotifications(false);
      if (row.conversation_id && profile.id) {
        await openChat(row.conversation_id, profile);
      }
    };
    notificationsList.append(item);
  });
}

function subscribeToNotifications() {
  if (!currentUser) return;
  if (notificationChannel) db.removeChannel(notificationChannel);
  notificationChannel = db.channel("notifications-" + currentUser.id)
    .on("postgres_changes", {
      event: "INSERT", schema: "public", table: "notifications",
      filter: "recipient_id=eq." + currentUser.id
    }, () => {
      loadNotifications();
      notificationsButton.classList.add("notification-arrived");
      setTimeout(() => notificationsButton.classList.remove("notification-arrived"), 900);
    })
    .subscribe();
  loadNotifications();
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
    await loadStories();
    subscribeToConversationList();
    subscribeToNotifications();
  } else {
    showApp(false);
  }
}

document.getElementById("signup").onclick = async () => {
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const usernameInput = document.getElementById("username");
  const email = emailInput.value.trim().toLowerCase();
  const password = passwordInput.value;
  const username = usernameInput.value.trim().toLowerCase();
  const signupButton = document.getElementById("signup");

  message.textContent = "";
  if (!email || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
    message.textContent = "Escribe un correo electrónico válido.";
    emailInput.focus();
    return;
  }
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    message.textContent = "El usuario debe tener entre 3 y 20 caracteres: letras, números o guion bajo.";
    usernameInput.focus();
    return;
  }
  if (password.length < 8) {
    message.textContent = "La contraseña debe tener al menos 8 caracteres.";
    passwordInput.focus();
    return;
  }

  signupButton.disabled = true;
  signupButton.textContent = "Creando cuenta...";
  message.textContent = "Estamos creando tu cuenta. Espera un momento.";
  try {
    const { data, error } = await db.auth.signUp({
      email,
      password,
      options: { data: { username, display_name: username } }
    });
    if (error) {
      const detail = (error.message || "").toLowerCase();
      if (detail.includes("already") || detail.includes("registered") || detail.includes("duplicate")) {
        message.textContent = "Ese correo o nombre de usuario ya está registrado. Prueba iniciar sesión o elige otro.";
      } else if (detail.includes("password")) {
        message.textContent = "La contraseña no cumple los requisitos. Usa al menos 8 caracteres.";
      } else if (detail.includes("network") || detail.includes("fetch")) {
        message.textContent = "No se pudo conectar. Revisa tu internet e inténtalo otra vez.";
      } else {
        message.textContent = "No se pudo crear la cuenta: " + error.message;
      }
      return;
    }
    if (!data.user) {
      message.textContent = "No se pudo confirmar el registro. Revisa los datos e inténtalo otra vez.";
      return;
    }
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      message.textContent = "Ese correo ya tiene una cuenta. Intenta iniciar sesión.";
      return;
    }
    if (data.session) {
      currentUser = data.session.user;
      message.textContent = "¡Cuenta creada! Bienvenido a 5 PESO.";
      showApp(true);
      await loadConversations();
      await loadStories();
      subscribeToConversationList();
      subscribeToNotifications();
    } else {
      message.textContent = "¡Registro recibido! Revisa tu correo para confirmar la cuenta y luego inicia sesión.";
    }
  } catch (error) {
    console.error("Error de registro:", error);
    message.textContent = "Ocurrió un problema al registrarte. Revisa tu conexión e inténtalo de nuevo.";
  } finally {
    signupButton.disabled = false;
    signupButton.textContent = "Crear cuenta";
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
  await loadStories();
  subscribeToConversationList();
  subscribeToNotifications();
};

document.getElementById("logout").onclick = async () => {
  if (activeRealtimeChannel) await db.removeChannel(activeRealtimeChannel);
  if (listRealtimeChannel) await db.removeChannel(listRealtimeChannel);
  if (notificationChannel) await db.removeChannel(notificationChannel);
  const { error } = await db.auth.signOut();
  if (error) {
    message.textContent = error.message;
    return;
  }
  currentUser = null;
  activeConversationId = null;
  notificationBadge.hidden = true;
  notificationsPanel.hidden = true;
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


async function renderPeople(users, heading = "") {
  searchResults.innerHTML = "";
  if (heading) {
    const title = document.createElement("div");
    title.className = "search-section-title";
    title.textContent = heading;
    searchResults.append(title);
  }
  if (!users.length) {
    const empty = document.createElement("p");
    empty.className = "search-hint";
    empty.textContent = "No se encontraron personas.";
    searchResults.append(empty);
    return;
  }
  users.forEach(user => {
    const item = document.createElement("div");
    item.className = "search-result-item";
    const name = profileName(user);
    const face = avatar(name, "", user.avatar_url);
    face.classList.add("search-result-avatar");
    face.title = "Ver perfil";
    face.style.cursor = "pointer";
    face.onclick = () => openPublicProfile(user);
    const label = document.createElement("button");
    label.type = "button";
    label.className = "search-result-name";
    label.textContent = "@" + (user.username || "usuario");
    label.title = "Ver perfil";
    label.onclick = () => openPublicProfile(user);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "search-message-button";
    button.textContent = "Mensaje";
    button.onclick = async () => {
      button.disabled = true;
      button.textContent = "Abriendo...";
      const { data: conversationId, error } = await db.rpc(
        "create_private_chat", { target_user_id: user.id }
      );
      if (error) {
        button.disabled = false;
        button.textContent = "Mensaje";
        const err = document.createElement("p");
        err.className = "search-hint";
        err.textContent = error.message;
        item.append(err);
        return;
      }
      searchResults.innerHTML = "";
      document.getElementById("searchUsername").value = "";
      await loadConversations();
      await openChat(conversationId, user);
    };
    item.append(face, label, button);
    searchResults.append(item);
  });
}

async function loadSuggestedPeople() {
  if (!currentUser) return;
  searchResults.innerHTML = '<p class="search-hint">Buscando personas para ti...</p>';
  const { data, error } = await db.from("profiles")
    .select("id,username,display_name,avatar_url")
    .neq("id", currentUser.id)
    .order("username", { ascending: true })
    .limit(6);
  if (error) {
    searchResults.textContent = "No se pudieron cargar sugerencias: " + error.message;
    return;
  }
  await renderPeople(data || [], "PERSONAS SUGERIDAS");
}

document.getElementById("searchUsername").addEventListener("focus", () => {
  if (!document.getElementById("searchUsername").value.trim()) loadSuggestedPeople();
});

document.getElementById("searchUsername").addEventListener("input", async event => {
  const query = event.target.value.trim();
  if (!query) {
    await loadSuggestedPeople();
    return;
  }
  const { data, error } = await db.from("profiles")
    .select("id,username,display_name,avatar_url")
    .neq("id", currentUser.id)
    .ilike("username", "%" + query + "%")
    .limit(10);
  if (error) {
    searchResults.textContent = error.message;
    return;
  }
  await renderPeople(data || [], "RESULTADOS");
});

/* Navegación móvil por secciones, estilo WhatsApp */
function setMobileSection(section) {
  document.body.dataset.mobileSection = section;
  document.querySelectorAll(".mobile-nav-button").forEach(button => {
    if (button.dataset.section === section) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}
document.querySelectorAll(".mobile-nav-button").forEach(button => {
  button.addEventListener("click", () => {
    if (document.body.classList.contains("chat-focused")) {
      document.body.classList.remove("chat-focused");
      app.classList.remove("mobile-chat-open");
    }
    setMobileSection(button.dataset.section);
  });
});
setMobileSection("chats");

document.getElementById("searchButton").onclick = async () => {
  const query = document.getElementById("searchUsername").value.trim();
  if (!query) {
    await loadSuggestedPeople();
    return;
  }
  searchResults.innerHTML = '<p class="search-hint">Buscando...</p>';
  const { data, error } = await db.from("profiles")
    .select("id,username,display_name,avatar_url")
    .neq("id", currentUser.id)
    .ilike("username", "%" + query + "%")
    .limit(10);
  if (error) {
    searchResults.textContent = error.message;
    return;
  }
  await renderPeople(data || [], "RESULTADOS");
};


/* Perfil público de otros usuarios */
const publicProfileModal = document.getElementById("publicProfileModal");
const publicProfilePhoto = document.getElementById("publicProfilePhoto");
const publicProfileName = document.getElementById("publicProfileName");
const publicProfileUsername = document.getElementById("publicProfileUsername");
const publicProfileBio = document.getElementById("publicProfileBio");

async function openPublicProfile(user) {
  if (!user?.id) return;
  publicProfileModal.hidden = false;
  publicProfileName.textContent = "Cargando perfil...";
  publicProfileUsername.textContent = "";
  publicProfileBio.textContent = "";
  publicProfilePhoto.removeAttribute("src");
  publicProfilePhoto.hidden = true;

  const { data, error } = await db.from("profiles")
    .select("id,username,display_name,bio,avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    publicProfileName.textContent = "No se pudo cargar el perfil";
    publicProfileBio.textContent = error.message;
    return;
  }
  const profile = data || user;
  publicProfileName.textContent = profileName(profile);
  publicProfileUsername.textContent = "@" + (profile.username || "usuario");
  publicProfileBio.textContent = profile.bio || "Sin biografía todavía.";
  if (profile.avatar_url) {
    publicProfilePhoto.src = profile.avatar_url;
    publicProfilePhoto.alt = "Foto de perfil de " + profileName(profile);
    publicProfilePhoto.hidden = false;
    publicProfilePhoto.onerror = () => {
      publicProfilePhoto.hidden = true;
    };
  }
}

document.getElementById("closePublicProfile").onclick = () => {
  publicProfileModal.hidden = true;
};
publicProfileModal.addEventListener("click", event => {
  if (event.target === publicProfileModal) publicProfileModal.hidden = true;
});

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
  identity.classList.add("profile-clickable");
  identity.setAttribute("role", "button");
  identity.setAttribute("tabindex", "0");
  identity.setAttribute("aria-label", "Ver perfil de " + name);
  identity.title = "Ver perfil";
  identity.onclick = () => openPublicProfile(user);
  identity.onkeydown = event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPublicProfile(user);
    }
  };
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
  const pinnedToggle = document.createElement("button");
  pinnedToggle.type = "button";
  pinnedToggle.className = "pinned-toggle";
  pinnedToggle.textContent = "📌";
  pinnedToggle.title = "Ver mensajes fijados";
  pinnedToggle.setAttribute("aria-label", "Ver mensajes fijados");
  head.append(pinnedToggle);

  const pinnedPanel = document.createElement("div");
  pinnedPanel.className = "pinned-panel";
  pinnedPanel.hidden = true;
  const pinnedTitle = document.createElement("strong");
  pinnedTitle.textContent = "Mensajes fijados";
  const pinnedItems = document.createElement("div");
  pinnedItems.className = "pinned-items";
  pinnedPanel.append(pinnedTitle, pinnedItems);
  pinnedToggle.onclick = async () => {
    pinnedPanel.hidden = !pinnedPanel.hidden;
    if (!pinnedPanel.hidden) await renderPinnedMessages();
  };

  const searchButton = document.createElement("button");
  searchButton.type = "button";
  searchButton.className = "chat-search-button";
  searchButton.textContent = "⌕";
  searchButton.title = "Buscar en esta conversación";
  searchButton.setAttribute("aria-label", "Buscar mensajes");
  head.append(searchButton);

  const galleryButton = document.createElement("button");
  galleryButton.type = "button";
  galleryButton.className = "chat-search-button gallery-toggle";
  galleryButton.textContent = "▦";
  galleryButton.title = "Galería compartida";
  galleryButton.setAttribute("aria-label", "Galería compartida");
  head.append(galleryButton);

  const searchPanel = document.createElement("div");
  searchPanel.className = "chat-search-panel";
  searchPanel.hidden = true;
  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.placeholder = "Buscar mensajes...";
  searchInput.setAttribute("aria-label", "Buscar mensajes");
  const searchResultsList = document.createElement("div");
  searchResultsList.className = "chat-search-results";
  searchPanel.append(searchInput, searchResultsList);
  searchButton.onclick = () => {
    searchPanel.hidden = !searchPanel.hidden;
    if (!searchPanel.hidden) searchInput.focus();
    else {
      searchInput.value = "";
      searchResultsList.innerHTML = "";
      messages.querySelectorAll(".message-row.search-match").forEach(row => row.classList.remove("search-match"));
    }
  };
  searchInput.addEventListener("input", () => {
    const query = searchInput.value.trim().toLocaleLowerCase();
    searchResultsList.innerHTML = "";
    messages.querySelectorAll(".message-row.search-match").forEach(row => row.classList.remove("search-match"));
    if (query.length < 2) {
      searchResultsList.textContent = query ? "Escribe al menos 2 caracteres." : "Escribe para buscar mensajes.";
      return;
    }
    const matches = [...messages.querySelectorAll(".message-row")].filter(row =>
      (row.dataset.searchText || "").toLocaleLowerCase().includes(query)
    );
    if (!matches.length) {
      searchResultsList.textContent = "No se encontraron mensajes.";
      return;
    }
    const count = document.createElement("p");
    count.className = "chat-search-count";
    count.textContent = matches.length + (matches.length === 1 ? " resultado" : " resultados");
    searchResultsList.append(count);
    matches.forEach(row => {
      row.classList.add("search-match");
      const result = document.createElement("button");
      result.type = "button";
      result.className = "chat-search-result";
      const excerpt = document.createElement("span");
      excerpt.textContent = row.dataset.searchText;
      const date = document.createElement("small");
      date.textContent = row.dataset.searchDate;
      result.append(excerpt, date);
      result.onclick = () => {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        row.classList.add("search-target");
        setTimeout(() => row.classList.remove("search-target"), 1600);
      };
      searchResultsList.append(result);
    });
  });

  const galleryPanel = document.createElement("section");
  galleryPanel.className = "shared-gallery-panel";
  galleryPanel.hidden = true;
  const galleryHeading = document.createElement("strong");
  galleryHeading.textContent = "Fotos compartidas";
  const galleryGrid = document.createElement("div");
  galleryGrid.className = "shared-gallery-grid";
  galleryPanel.append(galleryHeading, galleryGrid);
  galleryButton.onclick = async () => {
    galleryPanel.hidden = !galleryPanel.hidden;
    if (galleryPanel.hidden) return;
    galleryGrid.textContent = "Cargando fotos...";
    const { data: photos, error: photoError } = await db.from("messages")
      .select("id,attachment_path,created_at")
      .eq("conversation_id", conversationId)
      .not("attachment_path", "is", null)
      .order("created_at", { ascending: false });
    galleryGrid.innerHTML = "";
    if (photoError) { galleryGrid.textContent = "No se pudo cargar la galería: " + photoError.message; return; }
    if (!photos?.length) { galleryGrid.textContent = "Todavía no hay fotos compartidas."; return; }
    for (const photo of photos) {
      const { data: signed, error: signError } = await db.storage.from("chat-photos").createSignedUrl(photo.attachment_path, 900);
      if (signError) continue;
      const image = document.createElement("img");
      image.src = signed.signedUrl;
      image.alt = "Foto compartida";
      image.loading = "lazy";
      image.title = new Date(photo.created_at).toLocaleString("es-DO");
      image.onclick = () => window.open(signed.signedUrl, "_blank", "noopener");
      galleryGrid.append(image);
    }
    if (!galleryGrid.children.length) galleryGrid.textContent = "No se pudieron abrir las fotos."; 
  };

  const messages = document.createElement("div");
  messages.id = "chatMessages";
  messages.className = "chat-messages";
  const typingIndicator = document.createElement("div");
  typingIndicator.className = "typing-indicator";
  typingIndicator.textContent = (nicknameMap.get(user.id) || profileName(user)) + " está escribiendo…";
  typingIndicator.hidden = true;
  let remoteTypingTimer = null;
  let localTypingTimer = null;
  let lastTypingSent = 0;
  let replyingTo = null;
  const composer = document.createElement("div");
  composer.className = "message-composer";
  const replyBar = document.createElement("div");
  replyBar.className = "reply-bar";
  replyBar.hidden = true;
  const replyDetails = document.createElement("div");
  replyDetails.className = "reply-details";
  const replyLabel = document.createElement("strong");
  const replyText = document.createElement("span");
  replyDetails.append(replyLabel, replyText);
  const cancelReply = document.createElement("button");
  cancelReply.type = "button";
  cancelReply.className = "reply-cancel";
  cancelReply.textContent = "×";
  cancelReply.setAttribute("aria-label", "Cancelar respuesta");
  cancelReply.onclick = () => {
    replyingTo = null;
    replyBar.hidden = true;
  };
  replyBar.append(replyDetails, cancelReply);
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
  const photoInput = document.createElement("input");
  photoInput.type = "file";
  photoInput.accept = "image/jpeg,image/png,image/webp,image/gif";
  photoInput.hidden = true;
  photoInput.setAttribute("aria-label", "Seleccionar foto");
  const stickerButton = document.createElement("button");
  stickerButton.type = "button";
  stickerButton.className = "sticker-button";
  stickerButton.textContent = "☺";
  stickerButton.title = "Stickers y emojis";
  stickerButton.setAttribute("aria-label", "Abrir stickers y emojis");
  const stickerPicker = document.createElement("div");
  stickerPicker.className = "sticker-picker";
  stickerPicker.hidden = true;
  ["😀","😂","🥹","😍","😎","🤩","🥳","🤔","😴","😭","🔥","❤️","💜","👍","👏","🙏","🎉","⭐","🌈","🐱","🐶","🍕","⚽","🎮"].forEach(symbol => {
    const option = document.createElement("button");
    option.type = "button"; option.textContent = symbol; option.title = "Enviar " + symbol;
    option.onclick = () => { input.value += symbol; input.focus(); stickerPicker.hidden = true; };
    stickerPicker.append(option);
  });
  stickerButton.onclick = () => { stickerPicker.hidden = !stickerPicker.hidden; };

  const photoButton = document.createElement("button");
  photoButton.type = "button";
  photoButton.className = "photo-button";
  photoButton.textContent = "📷";
  photoButton.title = "Enviar una foto";
  photoButton.setAttribute("aria-label", "Enviar una foto");
  photoButton.onclick = () => photoInput.click();

  const locationButton = document.createElement("button");
  locationButton.type = "button";
  locationButton.className = "location-button";
  locationButton.textContent = "📍";
  locationButton.title = "Compartir mi ubicación GPS";
  locationButton.setAttribute("aria-label", "Compartir mi ubicación GPS");
  locationButton.onclick = async () => {
    if (!navigator.geolocation) {
      alert("Este navegador no permite obtener la ubicación.");
      return;
    }
    const approved = window.confirm(
      "5 PESO solicitará tu ubicación GPS exacta. Si aceptas el permiso del navegador, podrás confirmar antes de enviarla a esta conversación privada. ¿Continuar?"
    );
    if (!approved) return;
    locationButton.disabled = true;
    locationButton.textContent = "…";
    navigator.geolocation.getCurrentPosition(async position => {
      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;
      const accuracy = Math.round(position.coords.accuracy);
      const mapUrl = "https://www.google.com/maps?q=" +
        encodeURIComponent(latitude + "," + longitude);
      const sendLocation = window.confirm(
        "Ubicación obtenida (precisión aproximada: " + accuracy +
        " metros). ¿Enviar este punto exacto a la persona de este chat?"
      );
      if (sendLocation) {
        const { error } = await db.from("messages").insert({
          conversation_id: conversationId,
          sender_id: currentUser.id,
          content: "📍 Mi ubicación: " + mapUrl
        });
        if (error) alert("No se pudo enviar la ubicación: " + error.message);
        else {
          await loadMessages();
          await loadConversations();
        }
      }
      locationButton.disabled = false;
      locationButton.textContent = "📍";
    }, error => {
      locationButton.disabled = false;
      locationButton.textContent = "📍";
      const reason = error.code === 1 ? "Permiso denegado. Activa la ubicación para este sitio en el navegador."
        : error.code === 2 ? "No se pudo determinar tu ubicación. Comprueba el GPS."
        : "La solicitud tardó demasiado. Inténtalo de nuevo.";
      alert(reason);
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  };

  let mediaRecorder = null;
  let audioStream = null;
  let audioChunks = [];
  let recordingStartedAt = 0;
  const recordButton = document.createElement("button");
  recordButton.type = "button";
  recordButton.className = "voice-record-button";
  recordButton.textContent = "🎙️";
  recordButton.title = "Grabar nota de voz";
  recordButton.setAttribute("aria-label", "Grabar nota de voz");

  async function finishVoiceRecording(sendAudio) {
    if (!mediaRecorder || mediaRecorder.state === "inactive") return;
    const recorder = mediaRecorder;
    recorder.onstop = async () => {
      const chunks = audioChunks;
      audioChunks = [];
      if (audioStream) audioStream.getTracks().forEach(track => track.stop());
      audioStream = null;
      mediaRecorder = null;
      recordButton.disabled = false;
      recordButton.textContent = "🎙️";
      recordButton.classList.remove("is-recording");
      if (!sendAudio || !chunks.length) return;
      const mime = recorder.mimeType || "audio/webm";
      const extension = mime.includes("ogg") ? "ogg" : mime.includes("mp4") ? "m4a" : "webm";
      const blob = new Blob(chunks, { type: mime });
      if (blob.size > 10 * 1024 * 1024) {
        alert("El audio supera el límite de 10 MB. Graba uno más corto.");
        return;
      }
      recordButton.disabled = true;
      recordButton.textContent = "…";
      send.disabled = true;
      const path = conversationId + "/" + crypto.randomUUID() + "." + extension;
      try {
        const { error: uploadError } = await db.storage.from("chat-audios")
          .upload(path, blob, { contentType: mime, upsert: false });
        if (uploadError) throw uploadError;
        const { error: insertError } = await db.from("messages").insert({
          conversation_id: conversationId,
          sender_id: currentUser.id,
          content: "🎙️ Nota de voz",
          reply_to: replyingTo ? replyingTo.id : null,
          audio_path: path
        });
        if (insertError) {
          await db.storage.from("chat-audios").remove([path]);
          throw insertError;
        }
        replyingTo = null;
        replyBar.hidden = true;
        await loadMessages();
        await loadConversations();
      } catch (error) {
        alert("No se pudo enviar el audio: " + error.message);
      } finally {
        recordButton.disabled = false;
        recordButton.textContent = "🎙️";
        send.disabled = false;
      }
    };
    recorder.stop();
  }

  recordButton.onclick = async () => {
    if (mediaRecorder && mediaRecorder.state === "recording") {
      const elapsed = Date.now() - recordingStartedAt;
      if (elapsed < 700) {
        alert("Graba al menos un segundo antes de enviar.");
        return;
      }
      await finishVoiceRecording(true);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      alert("Tu navegador no admite grabación de audio. Prueba con Chrome actualizado y HTTPS.");
      return;
    }
    try {
      audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const supported = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]
        .find(type => MediaRecorder.isTypeSupported(type));
      mediaRecorder = supported ? new MediaRecorder(audioStream, { mimeType: supported }) : new MediaRecorder(audioStream);
      audioChunks = [];
      mediaRecorder.ondataavailable = event => {
        if (event.data?.size) audioChunks.push(event.data);
      };
      mediaRecorder.start();
      recordingStartedAt = Date.now();
      recordButton.textContent = "⏹️";
      recordButton.title = "Detener y enviar audio";
      recordButton.classList.add("is-recording");
    } catch (error) {
      if (audioStream) audioStream.getTracks().forEach(track => track.stop());
      audioStream = null;
      alert(error.name === "NotAllowedError"
        ? "No diste permiso para usar el micrófono."
        : "No se pudo iniciar la grabación: " + error.message);
    }
  };

  const send = document.createElement("button");
  send.type = "button";
  send.className = "send-button";
  send.textContent = "Enviar";
  composer.append(replyBar, stickerPicker, stickerButton, photoButton, locationButton, recordButton, input, send, photoInput);
  chatArea.append(head, searchPanel, pinnedPanel, galleryPanel, messages, typingIndicator, composer);

  function sendTypingState(typing) {
    if (!activeRealtimeChannel) return;
    activeRealtimeChannel.send({
      type: "broadcast",
      event: "typing",
      payload: { user_id: currentUser.id, typing }
    }).catch(error => console.warn("Typing broadcast:", error));
  }

  input.addEventListener("input", () => {
    const now = Date.now();
    if (input.value.trim() && now - lastTypingSent > 1800) {
      lastTypingSent = now;
      sendTypingState(true);
    }
    clearTimeout(localTypingTimer);
    localTypingTimer = setTimeout(() => sendTypingState(false), 2200);
  });

  async function renderPinnedMessages() {
    pinnedItems.innerHTML = "";
    const { data: pins, error } = await db.from("pinned_messages")
      .select("message_id,pinned_at").order("pinned_at", { ascending: false });
    if (error) { pinnedItems.textContent = "No se pudieron cargar los fijados: " + error.message; return; }
    const ids = (pins || []).map(pin => pin.message_id);
    if (!ids.length) { pinnedItems.textContent = "Todavía no hay mensajes fijados."; return; }
    const { data: pinnedRows, error: messageError } = await db.from("messages")
      .select("id,content,created_at").in("id", ids);
    if (messageError) { pinnedItems.textContent = "No se pudieron cargar los mensajes: " + messageError.message; return; }
    (pins || []).forEach(pin => {
      const msg = (pinnedRows || []).find(row => row.id === pin.message_id);
      if (!msg) return;
      const item = document.createElement("button"); item.type = "button"; item.className = "pinned-item";
      const copy = document.createElement("span"); copy.textContent = msg.content || "📷 Foto";
      const date = document.createElement("small"); date.textContent = new Date(msg.created_at).toLocaleDateString("es-DO");
      item.append(copy, date);
      item.onclick = () => {
        const target = messages.querySelector('[data-message-id="' + msg.id + '"]');
        if (!target) { alert("Este mensaje no está cargado en esta conversación."); return; }
        target.scrollIntoView({ behavior: "smooth", block: "center" }); target.classList.add("search-target");
        setTimeout(() => target.classList.remove("search-target"), 1600);
      };
      pinnedItems.append(item);
    });
  }

  async function loadMessages() {
    const { data, error } = await db
      .from("messages")
       .select("id,sender_id,content,created_at,reply_to,edited_at,attachment_path,audio_path")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });
    if (error) {
      messages.textContent = "Error cargando mensajes: " + error.message;
      return;
    }
    const messageIds = (data || []).map(item => item.id);
    let pinnedIds = new Set();
    if (messageIds.length) {
      const { data: pinData, error: pinError } = await db.from("pinned_messages").select("message_id").in("message_id", messageIds);
      if (pinError) console.warn("No se pudieron cargar mensajes fijados:", pinError.message);
      else pinnedIds = new Set((pinData || []).map(pin => pin.message_id));
    }
    const incomingIds = (data || [])
      .filter(item => item.sender_id !== currentUser.id)
      .map(item => item.id);

    // Mark incoming messages as read when this conversation is opened.
    if (incomingIds.length) {
      const readRows = incomingIds.map(message_id => ({
        message_id,
        user_id: currentUser.id
      }));
      const { error: readMarkError } = await db.from("message_reads")
        .upsert(readRows, { onConflict: "message_id,user_id", ignoreDuplicates: true });
      if (readMarkError) {
        console.warn("No se pudieron marcar mensajes como leídos:", readMarkError.message);
      }
    }

    let readReceipts = [];
    if (messageIds.length) {
      const { data: readData, error: readError } = await db
        .from("message_reads")
        .select("message_id,user_id,read_at")
        .in("message_id", messageIds);
      if (readError) {
        console.warn("No se pudieron cargar confirmaciones de lectura:", readError.message);
      } else {
        readReceipts = readData || [];
      }
    }

    let reactions = [];
    if (messageIds.length) {
      const { data: reactionData, error: reactionError } = await db
        .from("message_reactions")
        .select("id,message_id,user_id,emoji")
        .in("message_id", messageIds);
      if (reactionError) {
        messages.textContent = "Error cargando reacciones: " + reactionError.message;
        return;
      }
      reactions = reactionData || [];
    }
    messages.innerHTML = "";
    if (!data || data.length === 0) {
      const empty = document.createElement("div");
      empty.className = "chat-empty";
      empty.textContent = "Esta conversación está lista. Envía el primer mensaje.";
      messages.append(empty);
      return;
    }
    let previousMessageDay = "";
    for (const msg of data) {
      const messageDate = new Date(msg.created_at);
      const messageDay = messageDate.getFullYear() + "-" + messageDate.getMonth() + "-" + messageDate.getDate();
      if (messageDay !== previousMessageDay) {
        const separator = document.createElement("div");
        separator.className = "message-date-separator";
        const today = new Date();
        const yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);
        const isSameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
        separator.textContent = isSameDay(messageDate, today) ? "Hoy" : isSameDay(messageDate, yesterday) ? "Ayer" : messageDate.toLocaleDateString("es-DO", { day: "numeric", month: "long", year: "numeric" });
        messages.append(separator);
        previousMessageDay = messageDay;
      }
      const wrap = document.createElement("div");
      wrap.className = "message-row " + (msg.sender_id === currentUser.id ? "sent" : "received");
      wrap.dataset.messageId = msg.id;
      wrap.dataset.searchText = msg.content || (msg.attachment_path ? "Foto" : "");
      wrap.dataset.searchDate = new Date(msg.created_at).toLocaleString("es-DO", { dateStyle: "medium", timeStyle: "short" });
      const bubble = document.createElement("div");
      bubble.className = "message-bubble";
      const original = msg.reply_to ? data.find(item => item.id === msg.reply_to) : null;
      if (original) {
        const quote = document.createElement("div");
        quote.className = "message-quote";
        const quoteLabel = document.createElement("strong");
        quoteLabel.textContent = original.sender_id === currentUser.id ? "Tú" : name;
        const quoteText = document.createElement("span");
        quoteText.textContent = original.content;
        quote.append(quoteLabel, quoteText);
        bubble.append(quote);
      }
      if (msg.content && msg.content !== "📷 Foto") {
        const content = document.createElement("p");
        const linkPattern = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
        let lastIndex = 0;
        for (const match of msg.content.matchAll(linkPattern)) {
          const rawUrl = match[0];
          const start = match.index;
          let cleanUrl = rawUrl;
          while (/[.,!?;:)]$/.test(cleanUrl)) cleanUrl = cleanUrl.slice(0, -1);
          if (!cleanUrl) continue;
          content.append(document.createTextNode(msg.content.slice(lastIndex, start)));
          const link = document.createElement("a");
          link.href = cleanUrl.startsWith("www.") ? "https://" + cleanUrl : cleanUrl;
          link.textContent = cleanUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.className = "message-link";
          content.append(link);
          content.append(document.createTextNode(rawUrl.slice(cleanUrl.length)));
          lastIndex = start + rawUrl.length;
        }
        content.append(document.createTextNode(msg.content.slice(lastIndex)));
        bubble.append(content);
      }
      if (msg.audio_path) {
        const { data: audioData, error: audioError } = await db.storage
          .from("chat-audios").createSignedUrl(msg.audio_path, 3600);
        if (audioError) {
          const unavailable = document.createElement("p");
          unavailable.className = "photo-unavailable";
          unavailable.textContent = "No se pudo cargar este audio.";
          bubble.append(unavailable);
        } else {
          const audioWrap = document.createElement("div");
          audioWrap.className = "voice-message";
          const player = document.createElement("audio");
          player.preload = "metadata";
          player.src = audioData.signedUrl;
          player.setAttribute("aria-label", "Nota de voz");
          const playButton = document.createElement("button");
          playButton.type = "button";
          playButton.className = "voice-play-button";
          playButton.textContent = "▶";
          playButton.setAttribute("aria-label", "Reproducir audio");
          const waveform = document.createElement("div");
          waveform.className = "voice-waveform";
          for (let i = 0; i < 26; i++) {
            const bar = document.createElement("i");
            bar.style.setProperty("--wave-height", (5 + ((i * 17 + msg.id.charCodeAt(i % msg.id.length)) % 19)) + "px");
            waveform.append(bar);
          }
          const timeline = document.createElement("input");
          timeline.type = "range";
          timeline.className = "voice-timeline";
          timeline.min = "0";
          timeline.max = "100";
          timeline.value = "0";
          timeline.setAttribute("aria-label", "Progreso del audio");
          const durationLabel = document.createElement("span");
          durationLabel.className = "voice-duration";
          durationLabel.textContent = "0:00";
          const clock = seconds => {
            if (!Number.isFinite(seconds)) return "0:00";
            const total = Math.floor(seconds);
            return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
          };
          playButton.onclick = async () => {
            if (player.paused) {
              try {
                await player.play();
              } catch (error) {
                alert("No se pudo reproducir el audio. Inténtalo de nuevo.");
              }
            } else player.pause();
          };
          player.addEventListener("play", () => {
            playButton.textContent = "Ⅱ";
            playButton.setAttribute("aria-label", "Pausar audio");
          });
          player.addEventListener("pause", () => {
            playButton.textContent = "▶";
            playButton.setAttribute("aria-label", "Reproducir audio");
          });
          player.addEventListener("ended", () => {
            timeline.value = "0";
            durationLabel.textContent = clock(player.duration);
          });
          player.addEventListener("loadedmetadata", () => {
            durationLabel.textContent = clock(player.duration);
          });
          player.addEventListener("timeupdate", () => {
            if (Number.isFinite(player.duration) && player.duration > 0) {
              timeline.value = String(player.currentTime / player.duration * 100);
              durationLabel.textContent = clock(player.currentTime) + " / " + clock(player.duration);
            }
          });
          timeline.addEventListener("input", () => {
            if (Number.isFinite(player.duration)) {
              player.currentTime = Number(timeline.value) / 100 * player.duration;
            }
          });
          audioWrap.append(playButton, waveform, timeline, durationLabel, player);
          bubble.append(audioWrap);
        }
      }
      if (msg.attachment_path) {
        const { data: signedData, error: signedError } = await db.storage
          .from("chat-photos").createSignedUrl(msg.attachment_path, 3600);
        if (signedError) {
          const unavailable = document.createElement("p");
          unavailable.className = "photo-unavailable";
          unavailable.textContent = "No se pudo cargar esta foto.";
          bubble.append(unavailable);
        } else {
          const photo = document.createElement("img");
          photo.className = "chat-photo";
          photo.src = signedData.signedUrl;
          photo.alt = "Foto enviada en el chat";
          photo.loading = "lazy";
          photo.onclick = () => {
            const viewer = document.createElement("div");
            viewer.className = "photo-lightbox";
            viewer.setAttribute("role", "dialog");
            viewer.setAttribute("aria-label", "Vista de foto");
            const fullImage = document.createElement("img");
            fullImage.src = signedData.signedUrl;
            fullImage.alt = "Foto ampliada";
            const closeViewer = document.createElement("button");
            closeViewer.type = "button";
            closeViewer.className = "photo-lightbox-close";
            closeViewer.textContent = "×";
            closeViewer.setAttribute("aria-label", "Cerrar foto");
            const close = () => {
              viewer.remove();
              document.removeEventListener("keydown", onKeyDown);
            };
            const onKeyDown = event => {
              if (event.key === "Escape") close();
            };
            closeViewer.onclick = close;
            viewer.onclick = event => {
              if (event.target === viewer) close();
            };
            viewer.append(fullImage, closeViewer);
            document.body.append(viewer);
            document.addEventListener("keydown", onKeyDown);
          };
          bubble.append(photo);
          const savePhotoButton = document.createElement("button");
          savePhotoButton.type = "button";
          savePhotoButton.className = "reply-message-button";
          savePhotoButton.textContent = "Descargar foto";
          savePhotoButton.onclick = async () => {
            savePhotoButton.disabled = true;
            savePhotoButton.textContent = "Descargando...";
            try {
              const response = await fetch(signedData.signedUrl);
              if (!response.ok) throw new Error("No se pudo descargar la foto.");
              const blob = await response.blob();
              const objectUrl = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = objectUrl;
              link.download = "5peso-foto-" + msg.id + ".jpg";
              document.body.append(link);
              link.click();
              link.remove();
              setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
              savePhotoButton.textContent = "Descargada ✓";
              setTimeout(() => { savePhotoButton.textContent = "Descargar foto"; savePhotoButton.disabled = false; }, 1500);
            } catch (error) {
              savePhotoButton.textContent = "Descargar foto";
              savePhotoButton.disabled = false;
              alert(error.message || "No se pudo descargar la foto.");
            }
          };
          bubble.append(savePhotoButton);
        }
      }
      const stamp = document.createElement("small");
      stamp.textContent = formatTime(msg.created_at) + (msg.edited_at ? " · editado" : "");
      if (msg.sender_id === currentUser.id) {
        const seenByOther = readReceipts.some(receipt =>
          receipt.message_id === msg.id && receipt.user_id !== currentUser.id
        );
        const readStatus = document.createElement("small");
        readStatus.className = "message-read-status";
        readStatus.textContent = seenByOther ? " · ✓✓ Visto" : " · ✓ Enviado";
        stamp.append(readStatus);
      }
      const replyButton = document.createElement("button");
      replyButton.type = "button";
      replyButton.className = "reply-message-button";
      replyButton.textContent = "Responder";
      replyButton.onclick = () => {
        replyingTo = { id: msg.id, content: msg.content, sender_id: msg.sender_id };
        replyLabel.textContent = msg.sender_id === currentUser.id ? "Respondiendo a ti" : "Respondiendo a " + name;
        replyText.textContent = msg.content;
        replyBar.hidden = false;
        input.focus();
      };
      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.className = "reply-message-button";
      copyButton.textContent = "Copiar";
      copyButton.onclick = async () => {
        const textToCopy = msg.content || (msg.attachment_path ? "📷 Foto" : "");
        if (!textToCopy) return;
        try {
          await navigator.clipboard.writeText(textToCopy);
          copyButton.textContent = "Copiado ✓";
          setTimeout(() => { copyButton.textContent = "Copiar"; }, 1400);
        } catch (error) {
          alert("No se pudo copiar. Comprueba los permisos del navegador.");
        }
      };
      const translateButton = document.createElement("button");
      translateButton.type = "button";
      translateButton.className = "reply-message-button";
      translateButton.textContent = "Traducir";
      translateButton.title = "Abrir traducción del mensaje";
      translateButton.onclick = () => {
        if (!msg.content) return;
        const translateUrl = "https://translate.google.com/?sl=auto&tl=es&text=" +
          encodeURIComponent(msg.content) + "&op=translate";
        window.open(translateUrl, "_blank", "noopener,noreferrer");
      };
      bubble.append(stamp, replyButton, copyButton);
      if (msg.content) bubble.append(translateButton);

      const messageReactions = reactions.filter(item => item.message_id === msg.id);
      const reactionBar = document.createElement("div");
      reactionBar.className = "reaction-bar";
      const grouped = new Map();
      messageReactions.forEach(item => {
        const group = grouped.get(item.emoji) || { count: 0, mine: false };
        group.count += 1;
        if (item.user_id === currentUser.id) group.mine = true;
        grouped.set(item.emoji, group);
      });
      grouped.forEach((group, emoji) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "reaction-chip" + (group.mine ? " active" : "");
        chip.textContent = emoji + " " + group.count;
        chip.title = group.mine ? "Quitar tu reacción" : "Reaccionar";
        chip.onclick = async () => {
          chip.disabled = true;
          let result;
          if (group.mine) {
            result = await db.from("message_reactions").delete()
              .eq("message_id", msg.id).eq("user_id", currentUser.id).eq("emoji", emoji);
          } else {
            result = await db.from("message_reactions").insert({
              message_id: msg.id, user_id: currentUser.id, emoji
            });
          }
          if (result.error) {
            chip.disabled = false;
            alert("No se pudo actualizar la reacción: " + result.error.message);
            return;
          }
          await loadMessages();
        };
        reactionBar.append(chip);
      });

      const addReaction = document.createElement("button");
      addReaction.type = "button";
      addReaction.className = "reaction-add";
      addReaction.textContent = "+";
      addReaction.title = "Añadir reacción";
      const picker = document.createElement("div");
      picker.className = "reaction-picker";
      picker.hidden = true;
      ["❤️", "😂", "👍", "😮", "😢", "🔥"].forEach(emoji => {
        const option = document.createElement("button");
        option.type = "button";
        option.textContent = emoji;
        option.setAttribute("aria-label", "Reaccionar con " + emoji);
        option.onclick = async () => {
          option.disabled = true;
          const existing = messageReactions.find(item =>
            item.user_id === currentUser.id && item.emoji === emoji
          );
          const result = existing
            ? await db.from("message_reactions").delete().eq("id", existing.id)
            : await db.from("message_reactions").insert({
                message_id: msg.id, user_id: currentUser.id, emoji
              });
          if (result.error) {
            option.disabled = false;
            alert("No se pudo actualizar la reacción: " + result.error.message);
            return;
          }
          await loadMessages();
        };
        picker.append(option);
      });
      addReaction.onclick = () => { picker.hidden = !picker.hidden; };
      bubble.addEventListener("dblclick", async event => {
        if (event.target.closest("button")) return;
        const heart = "❤️";
        const existing = messageReactions.find(item => item.user_id === currentUser.id && item.emoji === heart);
        const result = existing
          ? await db.from("message_reactions").delete().eq("id", existing.id)
          : await db.from("message_reactions").insert({ message_id: msg.id, user_id: currentUser.id, emoji: heart });
        if (result.error) {
          alert("No se pudo actualizar la reacción: " + result.error.message);
          return;
        }
        await loadMessages();
      });
      reactionBar.append(addReaction);
      bubble.append(reactionBar, picker);

      const pinButton = document.createElement("button");
      pinButton.type = "button";
      pinButton.className = "pin-message-button" + (pinnedIds.has(msg.id) ? " is-pinned" : "");
      pinButton.textContent = pinnedIds.has(msg.id) ? "📌 Quitar fijado" : "📌 Fijar";
      pinButton.onclick = async () => {
        pinButton.disabled = true;
        const result = pinnedIds.has(msg.id)
          ? await db.from("pinned_messages").delete().eq("message_id", msg.id)
          : await db.from("pinned_messages").insert({ message_id: msg.id, pinned_by: currentUser.id });
        if (result.error) { pinButton.disabled = false; alert("No se pudo actualizar el mensaje fijado: " + result.error.message); return; }
        await loadMessages();
        if (!pinnedPanel.hidden) await renderPinnedMessages();
      };
      bubble.append(pinButton);

      if (msg.sender_id === currentUser.id) {
        const actions = document.createElement("div");
        actions.className = "message-owner-actions";

        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "message-action-button";
        editButton.textContent = "Editar";
        editButton.onclick = async () => {
          const answer = window.prompt("Edita tu mensaje:", msg.content);
          if (answer === null) return;
          const updatedContent = answer.trim();
          if (!updatedContent) {
            alert("El mensaje no puede quedar vacío.");
            return;
          }
          if (updatedContent.length > 4000) {
            alert("El mensaje es demasiado largo (máximo 4000 caracteres).");
            return;
          }
          editButton.disabled = true;
          const { error: editError } = await db.from("messages")
            .update({ content: updatedContent, edited_at: new Date().toISOString() })
            .eq("id", msg.id)
            .eq("sender_id", currentUser.id);
          editButton.disabled = false;
          if (editError) {
            alert("No se pudo editar: " + editError.message);
            return;
          }
          await loadMessages();
          await loadConversations();
        };

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "message-action-button delete";
        deleteButton.textContent = "Eliminar";
        deleteButton.onclick = async () => {
          if (!window.confirm("¿Seguro que quieres eliminar este mensaje?")) return;
          deleteButton.disabled = true;
          const { error: deleteError } = await db.from("messages")
            .delete()
            .eq("id", msg.id)
            .eq("sender_id", currentUser.id);
          deleteButton.disabled = false;
          if (deleteError) {
            alert("No se pudo eliminar: " + deleteError.message);
            return;
          }
          await loadMessages();
          await loadConversations();
        };

        actions.append(editButton, deleteButton);
        bubble.append(actions);
      }

      wrap.append(bubble);
      messages.append(wrap);
    }
    messages.scrollTop = messages.scrollHeight;
  }

  async function sendMessage() {
    const content = input.value.trim();
    if (!content || send.disabled) return;
    send.disabled = true;
    const { error } = await db.from("messages").insert({
      conversation_id: conversationId,
      sender_id: currentUser.id,
      content,
      reply_to: replyingTo ? replyingTo.id : null
    });
    send.disabled = false;
    if (error) {
      alert(error.message);
      return;
    }
    input.value = "";
    sendTypingState(false);
    clearTimeout(localTypingTimer);
    replyingTo = null;
    replyBar.hidden = true;
    await loadMessages();
    await loadConversations();
    input.focus();
  }

  photoInput.onchange = async () => {
    const file = photoInput.files?.[0];
    if (!file) return;
    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowedTypes.includes(file.type)) {
      alert("Selecciona una imagen JPG, PNG, WEBP o GIF.");
      photoInput.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      alert("La imagen debe pesar 5 MB o menos.");
      photoInput.value = "";
      return;
    }
    photoButton.disabled = true;
    send.disabled = true;
    photoButton.textContent = "…";
    try {
      const extension = file.type === "image/png" ? "png"
        : file.type === "image/webp" ? "webp"
        : file.type === "image/gif" ? "gif" : "jpg";
      const path = conversationId + "/" + crypto.randomUUID() + "." + extension;
      const { error: uploadError } = await db.storage.from("chat-photos")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      const caption = input.value.trim();
      const { error: insertError } = await db.from("messages").insert({
        conversation_id: conversationId,
        sender_id: currentUser.id,
        content: caption || "📷 Foto",
        reply_to: replyingTo ? replyingTo.id : null,
        attachment_path: path
      });
      if (insertError) {
        await db.storage.from("chat-photos").remove([path]);
        throw insertError;
      }
      input.value = "";
      replyingTo = null;
      replyBar.hidden = true;
      photoInput.value = "";
      await loadMessages();
      await loadConversations();
    } catch (error) {
      alert("No se pudo enviar la foto: " + error.message);
    } finally {
      photoButton.disabled = false;
      send.disabled = false;
      photoButton.textContent = "📷";
      photoInput.value = "";
      input.focus();
    }
  };

  send.onclick = sendMessage;
  input.addEventListener("keydown", event => {
    if (event.key === "Enter") sendMessage();
  });

  if (activeRealtimeChannel) await db.removeChannel(activeRealtimeChannel);
  activeRealtimeChannel = db.channel("chat-" + conversationId)
    .on("broadcast", { event: "typing" }, ({ payload }) => {
      if (!payload || payload.user_id === currentUser.id) return;
      typingIndicator.hidden = !payload.typing;
      clearTimeout(remoteTypingTimer);
      if (payload.typing) {
        remoteTypingTimer = setTimeout(() => {
          typingIndicator.hidden = true;
        }, 3000);
      }
    })
    .on("postgres_changes", {
      event: "INSERT", schema: "public", table: "messages",
      filter: "conversation_id=eq." + conversationId
    }, async () => {
      typingIndicator.hidden = true;
      clearTimeout(remoteTypingTimer);
      await loadMessages();
      await loadConversations();
    })
    .subscribe();

  await loadMessages();
}


/* 5 PESO: llamadas WebRTC */
let callPeer = null;
let callStream = null;
let callSignalChannel = null;
let activeCall = null;
let pendingIce = [];
let earlyCallSignals = [];
let callBusy = false;

const callModal = document.getElementById("callModal");
const callTitle = document.getElementById("callTitle");
const callStatus = document.getElementById("callStatus");
const remoteVideo = document.getElementById("remoteVideo");
const remoteAudio = document.getElementById("remoteAudio");
const localVideo = document.getElementById("localVideo");
const callAccept = document.getElementById("callAccept");
const callReject = document.getElementById("callReject");
const callHangup = document.getElementById("callHangup");
const callMute = document.getElementById("callMute");
const callCamera = document.getElementById("callCamera");

function showCallModal({ incoming = false, video = false } = {}) {
  callModal.hidden = false;
  callModal.classList.toggle("video-call", video);
  callAccept.hidden = !incoming;
  callReject.hidden = !incoming;
  callHangup.hidden = incoming;
  callMute.hidden = incoming;
  callCamera.hidden = incoming || !video;
  remoteVideo.hidden = !video;
  localVideo.hidden = !video;
}
function closeCallModal() {
  callModal.hidden = true;
  remoteVideo.srcObject = null;
  remoteAudio.srcObject = null;
  localVideo.srcObject = null;
}
function callDescription(signal) {
  return signal.payload && typeof signal.payload === "object" ? signal.payload : {};
}
async function sendCallSignal(type, payload = {}) {
  if (!activeCall) return;
  const { error } = await db.from("call_signals").insert({
    conversation_id: activeCall.conversationId,
    from_user: currentUser.id,
    to_user: activeCall.peerId,
    signal_type: type,
    payload
  });
  if (error) throw error;
}
function createCallPeer() {
  const pc = new RTCPeerConnection({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
  });
  pc.onicecandidate = event => {
    if (event.candidate && activeCall) {
      sendCallSignal("ice", { candidate: event.candidate.toJSON() }).catch(showCallError);
    }
  };
  pc.ontrack = event => {
    const stream = event.streams?.[0] || new MediaStream([event.track]);
    remoteAudio.srcObject = stream;
    remoteAudio.play().catch(() => {
      callStatus.textContent = "Toca la pantalla o permite el audio para escuchar.";
    });
    if (activeCall?.mode === "video") {
      remoteVideo.srcObject = stream;
      remoteVideo.play().catch(() => {});
    }
  };
  pc.oniceconnectionstatechange = () => {
    const state = pc.iceConnectionState;
    if (state === "checking") callStatus.textContent = "Buscando conexión entre dispositivos...";
    if (state === "connected" || state === "completed") callStatus.textContent = "Conectado";
    if (state === "disconnected") callStatus.textContent = "Conexión interrumpida. Intentando recuperar...";
    if (state === "failed") callStatus.textContent = "No se pudo conectar. Hace falta una ruta TURN o revisar la red.";
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "connected") callStatus.textContent = "Conectado";
    if (pc.connectionState === "connecting") callStatus.textContent = "Estableciendo audio y vídeo...";
    if (pc.connectionState === "failed") {
      callStatus.textContent = "Falló la conexión. La red puede necesitar un servidor TURN.";
    }
    if (pc.connectionState === "disconnected") {
      callStatus.textContent = "Conexión interrumpida. Intentando recuperar...";
    }
    if (pc.connectionState === "closed") finishCall(false);
  };
  return pc;
}
function showCallError(error) {
  callStatus.textContent = "Error: " + (error?.message || "No se pudo completar la llamada.");
}
async function addPendingIce() {
  if (!callPeer?.remoteDescription) return;
  const items = pendingIce.splice(0);
  for (const candidate of items) {
    try { await callPeer.addIceCandidate(candidate); } catch (error) { console.warn(error); }
  }
}
async function startCall(conversationId, user, mode) {
  if (callBusy || activeCall) {
    alert("Ya hay una llamada activa.");
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    alert("Este navegador no permite llamadas. Prueba con Chrome actualizado y HTTPS.");
    return;
  }
  callBusy = true;
  activeCall = {
    conversationId,
    peerId: user.id,
    peerName: nicknameMap.get(user.id) || profileName(user),
    mode,
    incoming: false
  };
  callTitle.textContent = "Llamando a " + activeCall.peerName;
  callStatus.textContent = "Esperando respuesta...";
  showCallModal({ video: mode === "video" });
  try {
    callStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: mode === "video"
    });
    localVideo.srcObject = callStream;
    localVideo.muted = true;
    callPeer = createCallPeer();
    callStream.getTracks().forEach(track => callPeer.addTrack(track, callStream));
    const offer = await callPeer.createOffer();
    await callPeer.setLocalDescription(offer);
    await sendCallSignal("offer", { description: callPeer.localDescription, mode });
  } catch (error) {
    showCallError(error);
    setTimeout(() => finishCall(true), 2200);
  } finally {
    callBusy = false;
  }
}
async function acceptIncomingCall() {
  if (!activeCall || !activeCall.incoming || callBusy) return;
  callBusy = true;
  try {
    callStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: activeCall.mode === "video"
    });
    localVideo.srcObject = callStream;
    localVideo.muted = true;
    callPeer = createCallPeer();
    callStream.getTracks().forEach(track => callPeer.addTrack(track, callStream));
    await callPeer.setRemoteDescription(activeCall.offer);
    await addPendingIce();
    const answer = await callPeer.createAnswer();
    await callPeer.setLocalDescription(answer);
    await sendCallSignal("answer", { description: callPeer.localDescription });
    callStatus.textContent = "Conectando...";
    showCallModal({ video: activeCall.mode === "video" });
  } catch (error) {
    showCallError(error);
    setTimeout(() => finishCall(true), 2200);
  } finally {
    callBusy = false;
  }
}
async function finishCall(notify = true) {
  const oldCall = activeCall;
  activeCall = null;
  if (notify && oldCall) {
    try {
      activeCall = oldCall;
      await sendCallSignal("hangup");
    } catch (error) { console.warn(error); }
    activeCall = null;
  }
  if (callPeer) {
    callPeer.ontrack = null;
    callPeer.onicecandidate = null;
    callPeer.close();
    callPeer = null;
  }
  if (callStream) {
    callStream.getTracks().forEach(track => track.stop());
    callStream = null;
  }
  pendingIce = [];
  earlyCallSignals = [];
  callBusy = false;
  closeCallModal();
}
async function handleCallSignal(signal) {
  if (!signal || signal.from_user === currentUser.id) return;
  const payload = callDescription(signal);
  if (signal.signal_type === "ice" && !activeCall) {
    earlyCallSignals.push(signal);
    if (earlyCallSignals.length > 60) earlyCallSignals.shift();
    return;
  }
  if (signal.signal_type === "offer") {
    if (activeCall) {
      const previous = activeCall;
      activeCall = {
        conversationId: signal.conversation_id,
        peerId: signal.from_user,
        peerName: "Contacto",
        mode: payload.mode === "video" ? "video" : "audio",
        incoming: true,
        offer: payload.description
      };
      try { await sendCallSignal("reject"); } catch (error) { console.warn(error); }
      activeCall = previous;
      return;
    }
    const { data: profile } = await db.from("profiles")
      .select("username,display_name")
      .eq("id", signal.from_user).maybeSingle();
    activeCall = {
      conversationId: signal.conversation_id,
      peerId: signal.from_user,
      peerName: profile ? profileName(profile) : "Contacto",
      mode: payload.mode === "video" ? "video" : "audio",
      incoming: true,
      offer: payload.description
    };
    callTitle.textContent = "Llamada de " + activeCall.peerName;
    callStatus.textContent = activeCall.mode === "video" ? "Videollamada entrante" : "Llamada de voz entrante";
    showCallModal({ incoming: true, video: activeCall.mode === "video" });
    const queued = earlyCallSignals.filter(item => item.conversation_id === activeCall.conversationId && item.from_user === activeCall.peerId);
    earlyCallSignals = earlyCallSignals.filter(item => !queued.includes(item));
    for (const item of queued) await handleCallSignal(item);
    return;
  }
  if (!activeCall || signal.conversation_id !== activeCall.conversationId ||
      signal.from_user !== activeCall.peerId) return;
  if (signal.signal_type === "answer" && callPeer && !activeCall.incoming) {
    await callPeer.setRemoteDescription(payload.description);
    await addPendingIce();
    callStatus.textContent = "Conectando...";
  } else if (signal.signal_type === "ice" && payload.candidate) {
    const candidate = new RTCIceCandidate(payload.candidate);
    if (callPeer?.remoteDescription) {
      try { await callPeer.addIceCandidate(candidate); } catch (error) { console.warn(error); }
    } else {
      pendingIce.push(candidate);
    }
  } else if (signal.signal_type === "reject") {
    callStatus.textContent = "La llamada fue rechazada.";
    setTimeout(() => finishCall(false), 1300);
  } else if (signal.signal_type === "hangup") {
    callStatus.textContent = "La llamada terminó.";
    setTimeout(() => finishCall(false), 800);
  }
}
function subscribeToCallSignals() {
  if (!currentUser) return;
  if (callSignalChannel) db.removeChannel(callSignalChannel);
  callSignalChannel = db.channel("calls-" + currentUser.id)
    .on("postgres_changes", {
      event: "INSERT", schema: "public", table: "call_signals",
      filter: "to_user=eq." + currentUser.id
    }, ({ new: signal }) => handleCallSignal(signal).catch(showCallError))
    .subscribe();
}
callAccept.onclick = () => acceptIncomingCall();
callReject.onclick = async () => {
  if (activeCall) {
    try { await sendCallSignal("reject"); } catch (error) { showCallError(error); }
  }
  finishCall(false);
};
callHangup.onclick = () => finishCall(true);
callMute.onclick = () => {
  if (!callStream) return;
  const track = callStream.getAudioTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  callMute.textContent = track.enabled ? "Micrófono" : "Activar micrófono";
};
callCamera.onclick = () => {
  if (!callStream) return;
  const track = callStream.getVideoTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  callCamera.textContent = track.enabled ? "Cámara" : "Activar cámara";
};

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


// Mejoras globales de experiencia y accesibilidad
(function enhanceAppExperience() {
  const themeToggle = document.getElementById("themeToggle");
  const savedTheme = localStorage.getItem("5peso-theme") || "dark";
  document.body.classList.toggle("light-theme", savedTheme === "light");
  if (themeToggle) {
    themeToggle.textContent = savedTheme === "light" ? "☾" : "☀";
    themeToggle.onclick = () => {
      const light = !document.body.classList.contains("light-theme");
      document.body.classList.toggle("light-theme", light);
      localStorage.setItem("5peso-theme", light ? "light" : "dark");
      themeToggle.textContent = light ? "☾" : "☀";
      themeToggle.title = light ? "Cambiar a tema oscuro" : "Cambiar a tema claro";
    };
  }
  const connectionStatus = document.querySelector(".topbar-status");
  const updateConnectionStatus = () => {
    if (!connectionStatus) return;
    const online = navigator.onLine;
    connectionStatus.innerHTML = online
      ? '<span class="online-dot"></span> Conectado'
      : '<span class="offline-dot"></span> Sin conexión';
    connectionStatus.classList.toggle("is-offline", !online);
    connectionStatus.setAttribute("role", "status");
    connectionStatus.setAttribute("aria-live", "polite");
  };
  window.addEventListener("online", updateConnectionStatus);
  window.addEventListener("offline", updateConnectionStatus);
  updateConnectionStatus();

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (notificationsPanel && !notificationsPanel.hidden) toggleNotifications(false);
      if (profilePanel && !profilePanel.hidden) profilePanel.hidden = true;
      const search = document.querySelector(".chat-search-panel");
      if (search && !search.hidden) {
        search.hidden = true;
        const field = search.querySelector("input");
        if (field) field.value = "";
      }
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      if (app.hidden) return;
      event.preventDefault();
      const field = document.getElementById("searchUsername");
      if (field) {
        field.focus();
        field.select();
      }
    }
  });
})();


/* Comprobación de actualizaciones de la aplicación Android */
async function checkForAppUpdates() {
  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  if (!isNative || APP_VERSION === "__APP_VERSION__") return;
  try {
    const response = await fetch("https://api.github.com/repos/smithparedesj-byte/5peso/releases/latest", {
      headers: { "Accept": "application/vnd.github+json" },
      cache: "no-store"
    });
    if (!response.ok) return;
    const release = await response.json();
    const latest = String(release.tag_name || "").replace(/^v/, "");
    const currentParts = APP_VERSION.split(".").map(Number);
    const latestParts = latest.split(".").map(Number);
    const newer = latestParts.some((part, index) =>
      part > (currentParts[index] || 0) &&
      latestParts.slice(0, index).every((value, i) => value === (currentParts[i] || 0))
    );
    if (!newer) return;
    const apk = (release.assets || []).find(asset => asset.name.endsWith(".apk"));
    if (!apk) return;
    if (document.getElementById("appUpdateNotice")) return;
    const notice = document.createElement("aside");
    notice.id = "appUpdateNotice";
    notice.setAttribute("role", "status");
    notice.style.cssText = "position:fixed;z-index:3000;left:14px;right:14px;bottom:90px;padding:16px;border:1px solid #8f4eff;border-radius:16px;background:#171020;color:#fff;box-shadow:0 12px 40px #0008;display:flex;gap:12px;align-items:center;justify-content:space-between;font:14px system-ui";
    const copy = document.createElement("span");
    copy.textContent = "Hay una nueva versión de 5 PESO (" + latest + ").";
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px;flex-shrink:0";
    const later = document.createElement("button");
    later.type = "button";
    later.textContent = "Luego";
    later.onclick = () => notice.remove();
    const update = document.createElement("button");
    update.type = "button";
    update.textContent = "Actualizar";
    update.onclick = () => {
      window.open(release.html_url, "_blank");
    };
    actions.append(later, update);
    notice.append(copy, actions);
    document.body.append(notice);
  } catch (error) {
    console.warn("No se pudo comprobar la actualización:", error);
  }
}
window.addEventListener("load", () => setTimeout(checkForAppUpdates, 5000));
