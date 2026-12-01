document.addEventListener('DOMContentLoaded', () => {
  const currentUser = ApiClient.getUser();
  const navUserEl = document.getElementById('nav-user-name');
  if (currentUser && navUserEl) {
    navUserEl.textContent = currentUser.nama_pengguna;
  }

  if (!window.SportifySidebar) {
    return;
  }

  const radios = document.querySelectorAll('input[name="sidebar-mode"]');
  const activeMode = window.SportifySidebar.getMode();

  radios.forEach((radio) => {
    radio.checked = radio.value === activeMode;

    radio.addEventListener('change', () => {
      if (radio.checked && window.SportifySidebar) {
        window.SportifySidebar.setMode(radio.value);
      }
    });
  });
});