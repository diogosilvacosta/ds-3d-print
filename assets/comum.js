// menu do telemóvel nas páginas de serviço e configuradores
const botao = document.getElementById('hamburger'), menu = document.getElementById('mobile-menu');
if (botao && menu) {
  botao.addEventListener('click', () => botao.setAttribute('aria-expanded', menu.classList.toggle('open')));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) { menu.classList.remove('open'); botao.setAttribute('aria-expanded', 'false'); } });
}
