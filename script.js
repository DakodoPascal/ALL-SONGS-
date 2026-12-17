'use strict';

/*
 * ALL SONGS — interface connectée au backend Google Apps Script.
 * Ne mettez jamais le mot de passe administrateur dans ce fichier.
 */
const API_URL = 'https://script.google.com/macros/s/AKfycbzgp62WhzefTBf9sdaVJDfxVWiVgB_9PeoB1eKsJucEPFp3h8HFXN_RcyuPCoC4sX-K9A/exec';
const ADMIN_EMAIL = 'kanvapro120@gmail.com';
const MAX_AUDIO_SIZE = 8 * 1024 * 1024;
const MAX_COVER_SIZE = 2 * 1024 * 1024;

const $ = (id) => document.getElementById(id);
let publicSongs = [];
let adminSongs = [];
let selectedCategory = 'Toutes';
let adminStatus = 'all';
let sessionToken = sessionStorage.getItem('allSongsAdminToken') || '';
let editingSong = null;

function setNotice(id, message, type='') {
  const el = $(id);
  if (!el) return;
  el.textContent = message || '';
  el.className = 'notice' + (type ? ' ' + type : '');
}
function escapeHtml(value='') {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function formatNumber(value) {
  return new Intl.NumberFormat('fr-FR').format(Number(value) || 0);
}
function api(action, data={}) {
  return fetch(API_URL, {
    method: 'POST',
    headers: {'Content-Type':'text/plain;charset=utf-8'},
    body: JSON.stringify({action, ...data})
  }).then(async response => {
    const text = await response.text();
    let result;
    try { result = JSON.parse(text); }
    catch (_) { throw new Error('Réponse du serveur illisible. Vérifiez le déploiement Apps Script.'); }
    if (!response.ok || result.success === false) throw new Error(result.message || 'Erreur serveur.');
    return result;
  }).catch(error => {
    if (error instanceof TypeError) {
      throw new Error('Connexion au serveur impossible (souvent un blocage CORS du navigateur). Vérifiez l’URL du backend et le déploiement. Si ce message persiste, il faudra servir la page depuis Google Apps Script plutôt que GitHub Pages.');
    }
    throw error;
  });
}
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier.'));
    reader.readAsDataURL(file);
  });
}
function showModal(id) { $(id).classList.remove('hidden'); }
function hideModal(id) { $(id).classList.add('hidden'); }
function showPublic() {
  $('adminView').classList.add('hidden');
  $('hero').classList.remove('hidden');
  $('librarySection').classList.remove('hidden');
  document.querySelectorAll('.nav-link').forEach(b => b.classList.remove('active'));
}
function showAdmin() {
  $('hero').classList.add('hidden');
  $('librarySection').classList.add('hidden');
  $('adminView').classList.remove('hidden');
  window.scrollTo({top:0, behavior:'smooth'});
}
function statusText(status) {
  return status === 'active' ? 'Publiée' : status === 'deleted' ? 'Dans la corbeille' : 'Désactivée';
}
function coverMarkup(url, className='cover') {
  return url ? `<div class="${className}"><img src="${escapeHtml(url)}" alt="Pochette" loading="lazy" onerror="this.parentElement.textContent='♫'"></div>` : `<div class="${className}">♫</div>`;
}
function renderFilters() {
  const categories = ['Toutes', ...new Set(publicSongs.map(s => s.category).filter(Boolean))];
  $('categoryFilters').innerHTML = categories.map(c =>
    `<button class="filter-chip ${c===selectedCategory?'active':''}" data-category="${escapeHtml(c)}">${escapeHtml(c)}</button>`
  ).join('');
}
function renderPublicSongs() {
  const query = $('searchInput').value.trim().toLowerCase();
  const songs = publicSongs.filter(s => {
    const matchesText = [s.title,s.artist,s.category].join(' ').toLowerCase().includes(query);
    return matchesText && (selectedCategory === 'Toutes' || s.category === selectedCategory);
  });
  $('songCount').textContent = `${formatNumber(publicSongs.length)} chanson(s) disponible(s)`;
  $('songGrid').innerHTML = songs.map(s => `
    <article class="song-card">
      ${coverMarkup(s.coverUrl)}
      <h3 title="${escapeHtml(s.title)}">${escapeHtml(s.title)}</h3>
      <p class="artist">${escapeHtml(s.artist)}</p>
      <div class="song-meta"><span>${escapeHtml(s.category || 'Autres')}</span><span>${formatNumber(s.downloads)} téléchargement(s)</span></div>
      <div class="song-actions">
        <button class="button button-outline" data-play="${escapeHtml(s.id)}">▶ Écouter</button>
        <button class="button button-primary" data-download="${escapeHtml(s.id)}">↓ Télécharger</button>
      </div>
    </article>`).join('');
  $('emptyState').classList.toggle('hidden', songs.length !== 0);
  $('songGrid').classList.toggle('hidden', songs.length === 0);
}
async function loadPublicSongs() {
  $('songGrid').innerHTML = '<div class="loading-state">Chargement de la bibliothèque…</div>';
  try {
    const result = await api('public_list');
    publicSongs = Array.isArray(result.songs) ? result.songs : [];
    renderFilters();
    renderPublicSongs();
    setNotice('publicNotice', '');
  } catch (error) {
    $('songGrid').innerHTML = '<div class="loading-state">La bibliothèque ne peut pas être chargée.</div>';
    setNotice('publicNotice', error.message, 'error');
  }
}
function startPlayer(song) {
  if (!song || !song.audioUrl) return;
  $('playerTitle').textContent = song.title || 'Chanson';
  $('playerArtist').textContent = song.artist || '';
  $('playerCover').innerHTML = song.coverUrl ? `<img src="${escapeHtml(song.coverUrl)}" alt="">` : '♫';
  $('audioPlayer').src = song.audioUrl;
  $('playerBar').classList.remove('hidden');
  $('audioPlayer').play().catch(() => {});
}
async function downloadSong(song) {
  if (!song || !song.audioUrl) return;
  try { await api('count_download', {songId:song.id}); } catch (e) { console.warn('Compteur non actualisé:', e.message); }
  const link = document.createElement('a');
  link.href = song.audioUrl;
  link.target = '_blank';
  link.rel = 'noopener';
  link.download = '';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(loadPublicSongs, 1200);
}
function updateStats() {
  $('statTotal').textContent = formatNumber(adminSongs.length);
  $('statActive').textContent = formatNumber(adminSongs.filter(s => s.status === 'active').length);
  $('statDisabled').textContent = formatNumber(adminSongs.filter(s => s.status === 'disabled').length);
  $('statDownloads').textContent = formatNumber(adminSongs.reduce((sum,s) => sum + (Number(s.downloads)||0),0));
}
function renderAdminSongs() {
  const query = $('adminSearch').value.trim().toLowerCase();
  const songs = adminSongs.filter(s => {
    const matchesStatus = adminStatus === 'all' || s.status === adminStatus;
    const matchesText = [s.title,s.artist,s.category].join(' ').toLowerCase().includes(query);
    return matchesStatus && matchesText;
  });
  $('adminSongList').innerHTML = songs.length ? songs.map(s => `
    <article class="admin-row">
      ${coverMarkup(s.coverUrl,'admin-thumb')}
      <div><h3>${escapeHtml(s.title)}</h3><p>${escapeHtml(s.artist)} · ${escapeHtml(s.category || 'Autres')} · ${formatNumber(s.downloads)} téléchargement(s)</p><span class="status-label">${statusText(s.status)}</span></div>
      <div class="admin-actions">
        ${s.status === 'active' ? `<button class="small-button" data-change-status="disabled" data-id="${escapeHtml(s.id)}">Désactiver</button>` : s.status === 'deleted' ? `<button class="small-button" data-change-status="disabled" data-id="${escapeHtml(s.id)}">Restaurer</button>` : `<button class="small-button" data-change-status="active" data-id="${escapeHtml(s.id)}">Publier</button>`}
        ${s.status !== 'deleted' ? `<button class="small-button" data-edit="${escapeHtml(s.id)}">Modifier</button><button class="small-button danger" data-change-status="deleted" data-id="${escapeHtml(s.id)}">Corbeille</button>` : `<button class="small-button danger" data-delete="${escapeHtml(s.id)}">Supprimer définitivement</button>`}
      </div>
    </article>`).join('') : '<div class="empty-state">Aucune chanson dans cette sélection.</div>';
}
async function loadAdminSongs() {
  const result = await api('admin_list', {token:sessionToken});
  adminSongs = Array.isArray(result.songs) ? result.songs : [];
  updateStats();
  renderAdminSongs();
}
async function login(email, password) {
  const result = await api('admin_login', {email, password});
  if (!result.token) throw new Error('Le serveur n’a pas renvoyé de session.');
  sessionToken = result.token;
  sessionStorage.setItem('allSongsAdminToken', sessionToken);
  $('adminPassword').value = '';
  showAdmin();
  await loadAdminSongs();
}
async function logout() {
  try { if (sessionToken) await api('admin_logout', {token:sessionToken}); } catch (_) {}
  sessionToken = '';
  sessionStorage.removeItem('allSongsAdminToken');
  adminSongs = [];
  showPublic();
  setNotice('publicNotice','Vous êtes déconnecté.','success');
}
function openSongForm(song=null) {
  editingSong = song;
  $('songForm').reset();
  $('songId').value = song ? song.id : '';
  $('songModalTitle').textContent = song ? 'Modifier la chanson' : 'Ajouter une chanson';
  $('songTitle').value = song ? song.title : '';
  $('songArtist').value = song ? song.artist : '';
  $('songCategory').value = song ? (song.category || 'Autres') : 'Gospel';
  $('songYear').value = song ? song.year || '' : '';
  $('songDescription').value = song ? song.description || '' : '';
  $('songFormHint').textContent = song ? 'Laissez un fichier vide pour conserver le fichier déjà enregistré.' : 'Le fichier audio est obligatoire. La nouvelle chanson sera désactivée jusqu’à sa publication.';
  $('songError').textContent = '';
  showModal('songModal');
}
async function saveSong(event) {
  event.preventDefault();
  const audioFile = $('songAudio').files[0];
  const coverFile = $('songCover').files[0];
  const id = $('songId').value;
  if (!id && !audioFile) { $('songError').textContent = 'Choisissez un fichier audio.'; return; }
  if (audioFile && audioFile.size > MAX_AUDIO_SIZE) { $('songError').textContent = 'Le fichier audio dépasse 8 Mo.'; return; }
  if (coverFile && coverFile.size > MAX_COVER_SIZE) { $('songError').textContent = 'La pochette dépasse 2 Mo.'; return; }
  const button = $('saveSongButton');
  button.disabled = true; button.textContent = 'Enregistrement…';
  $('songError').textContent = '';
  try {
    const payload = {
      token:sessionToken,
      title:$('songTitle').value.trim(),
      artist:$('songArtist').value.trim(),
      category:$('songCategory').value,
      year:$('songYear').value,
      description:$('songDescription').value.trim()
    };
    if (audioFile) {
      payload.audioBase64 = await fileToBase64(audioFile);
      payload.audioName = audioFile.name;
      payload.audioMimeType = audioFile.type || 'audio/mpeg';
    }
    if (coverFile) {
      payload.coverBase64 = await fileToBase64(coverFile);
      payload.coverName = coverFile.name;
      payload.coverMimeType = coverFile.type;
    }
    if (id) { payload.songId = id; await api('edit_song', payload); }
    else { await api('add_song', payload); }
    hideModal('songModal');
    await loadAdminSongs();
    setNotice('adminNotice', id ? 'Chanson modifiée.' : 'Chanson ajoutée. Elle est désactivée jusqu’à sa publication.', 'success');
  } catch (error) {
    $('songError').textContent = error.message;
  } finally {
    button.disabled = false; button.textContent = 'Enregistrer';
  }
}
async function changeStatus(id,status) {
  const confirmText = status === 'deleted' ? 'Placer cette chanson dans la corbeille ?' : status === 'active' ? 'Publier cette chanson ?' : 'Désactiver ou restaurer cette chanson ?';
  if (!confirm(confirmText)) return;
  try {
    await api('set_status',{token:sessionToken,songId:id,status});
    await loadAdminSongs();
    setNotice('adminNotice','Statut mis à jour.','success');
  } catch (error) { setNotice('adminNotice',error.message,'error'); }
}
async function permanentlyDelete(id) {
  if (!confirm('Supprimer définitivement cette chanson et ses fichiers Drive ? Cette action ne peut pas être annulée.')) return;
  try {
    await api('delete_song',{token:sessionToken,songId:id});
    await loadAdminSongs();
    setNotice('adminNotice','Chanson supprimée définitivement.','success');
  } catch (error) { setNotice('adminNotice',error.message,'error'); }
}
function editSong(id) {
  const song = adminSongs.find(s => String(s.id) === String(id));
  if (song) openSongForm(song);
}

document.addEventListener('click', async event => {
  const target = event.target.closest('button');
  if (!target) return;
  if (target.dataset.category) { selectedCategory = target.dataset.category; renderFilters(); renderPublicSongs(); }
  if (target.dataset.play) startPlayer(publicSongs.find(s => String(s.id) === target.dataset.play));
  if (target.dataset.download) downloadSong(publicSongs.find(s => String(s.id) === target.dataset.download));
  if (target.dataset.close) hideModal(target.dataset.close);
  if (target.dataset.status) { adminStatus = target.dataset.status; document.querySelectorAll('#adminTabs .tab').forEach(b => b.classList.toggle('active', b === target)); renderAdminSongs(); }
  if (target.dataset.changeStatus) await changeStatus(target.dataset.id,target.dataset.changeStatus);
  if (target.dataset.delete) await permanentlyDelete(target.dataset.delete);
  if (target.dataset.edit) editSong(target.dataset.edit);
});
$('homeLink').addEventListener('click',()=>{showPublic();$('hero').scrollIntoView({behavior:'smooth'});$('homeLink').classList.add('active');});
$('brandHome').addEventListener('click',e=>{e.preventDefault();showPublic();window.scrollTo({top:0,behavior:'smooth'});});
$('libraryLink').addEventListener('click',()=>{showPublic();$('librarySection').scrollIntoView({behavior:'smooth'});$('libraryLink').classList.add('active');});
$('categoriesLink').addEventListener('click',()=>{showPublic();$('categoryFilters').scrollIntoView({behavior:'smooth'});$('categoriesLink').classList.add('active');});
$('exploreButton').addEventListener('click',()=>$('librarySection').scrollIntoView({behavior:'smooth'}));
$('searchInput').addEventListener('input',renderPublicSongs);
$('adminSearch').addEventListener('input',renderAdminSongs);
$('adminEntry').addEventListener('click',()=>{
  if (sessionToken) {
    showAdmin();
    loadAdminSongs().catch(async error=>{await logout();$('loginError').textContent=error.message;showModal('loginModal');});
  } else showModal('loginModal');
});
$('loginForm').addEventListener('submit',async event=>{
  event.preventDefault();
  $('loginError').textContent='';
  const button=$('loginButton');button.disabled=true;button.textContent='Connexion…';
  try {
    const email=$('adminEmail').value.trim().toLowerCase();
    if (email !== ADMIN_EMAIL) throw new Error('Utilisez l’adresse administrateur autorisée.');
    await login(email,$('adminPassword').value);
    hideModal('loginModal');
  } catch(error) {$('loginError').textContent=error.message;}
  finally {button.disabled=false;button.textContent='Se connecter';}
});
$('logoutButton').addEventListener('click',logout);
$('addSongButton').addEventListener('click',()=>openSongForm());
$('songForm').addEventListener('submit',saveSong);
$('closePlayer').addEventListener('click',()=>{$('audioPlayer').pause();$('audioPlayer').removeAttribute('src');$('playerBar').classList.add('hidden');});
$('themeButton').addEventListener('click',()=>document.body.classList.toggle('light-theme'));
$('yearNow').textContent=new Date().getFullYear();
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>hideModal(button.dataset.close)));
document.querySelectorAll('.modal-backdrop').forEach(backdrop=>backdrop.addEventListener('click',e=>{if(e.target===backdrop)hideModal(backdrop.id);}));

showPublic();
loadPublicSongs();
if (sessionToken) {
  loadAdminSongs().then(showAdmin).catch(()=>{sessionToken='';sessionStorage.removeItem('allSongsAdminToken');});
}
