import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Project URL already entered. Add your sb_publishable_ key between the quotes below.
const SUPABASE_URL = 'https://taangabvtzpehpsalish.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_wKhczy1824N72zafoUEgqA_VwVX7QbG';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);
let currentUser = null;

function status(id, message) { $(id).textContent = message; }

async function refreshSession() {
  const { data: { session } } = await supabase.auth.getSession();
  currentUser = session?.user ?? null;
  $('auth').hidden = !!currentUser;
  $('app').hidden = !currentUser;
  if (currentUser) {
    $('who').textContent = currentUser.email;
    await loadFeed();
  }
}

$('signup').addEventListener('click', async () => {
  const email = $('email').value.trim();
  const password = $('password').value;
  if (!email || password.length < 8) return status('authStatus', 'Escribe tu correo y una contraseña de al menos 8 caracteres.');
  const { error } = await supabase.auth.signUp({ email, password });
  status('authStatus', error ? error.message : 'Cuenta creada. Revisa tu correo para confirmar el registro y luego inicia sesión.');
});

$('login').addEventListener('click', async () => {
  const { error } = await supabase.auth.signInWithPassword({
    email: $('email').value.trim(), password: $('password').value
  });
  status('authStatus', error ? error.message : 'Sesión iniciada.');
  if (!error) await refreshSession();
});

$('logout').addEventListener('click', async () => {
  await supabase.auth.signOut();
  await refreshSession();
});

$('publish').addEventListener('click', async () => {
  const content = $('postText').value.trim();
  if (!content) return status('postStatus', 'Escribe algo antes de publicar.');
  const { error } = await supabase.from('posts').insert({ user_id: currentUser.id, content });
  status('postStatus', error ? error.message : '¡Publicación compartida!');
  if (!error) { $('postText').value = ''; await loadFeed(); }
});

async function loadFeed() {
  const { data, error } = await supabase.from('posts').select('id, content, created_at, user_id').order('created_at', { ascending: false }).limit(50);
  if (error) { $('feed').textContent = 'No se pudo cargar el muro: ' + error.message; return; }
  $('feed').innerHTML = '';
  if (!data.length) { $('feed').textContent = 'Todavía no hay publicaciones. ¡Sé el primero!'; return; }
  for (const item of data) {
    const article = document.createElement('article');
    article.className = 'post';
    const content = document.createElement('div');
    content.textContent = item.content;
    const meta = document.createElement('div');
    meta.className = 'muted';
    meta.textContent = new Date(item.created_at).toLocaleString();
    article.append(content, meta);
    $('feed').append(article);
  }
}

supabase.auth.onAuthStateChange((_event, session) => {
  currentUser = session?.user ?? null;
  $('auth').hidden = !!currentUser;
  $('app').hidden = !currentUser;
  if (currentUser) { $('who').textContent = currentUser.email; loadFeed(); }
});
refreshSession();
