// TPT Decentralized Social Network - Frontend JavaScript

class TPTRouter {
  constructor() {
    this.routes = {};
    this.currentRoute = null;
  }

  addRoute(path, handler) {
    this.routes[path] = handler;
  }

  navigate(path) {
    if (this.routes[path]) {
      this.currentRoute = path;
      this.routes[path]();
    } else {
      console.error('Route not found:', path);
    }
  }
}

class TPTAuth {
  constructor() {
    this.token = localStorage.getItem('tpt_token');
    this.user = null;
    this.publicKey = null;
    this.privateKey = null;
  }

  async login(email, password) {
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (response.ok) {
        this.token = data.token;
        this.user = { id: data.userId, email };
        this.publicKey = data.publicKey;
        localStorage.setItem('tpt_token', this.token);
        localStorage.setItem('tpt_user', JSON.stringify(this.user));
        localStorage.setItem('tpt_public_key', this.publicKey);
        return { success: true };
      } else {
        return { success: false, error: data.error };
      }
    } catch (error) {
      console.error('Login error:', error);
      return { success: false, error: 'Network error' };
    }
  }

  async register(username, email, password) {
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username, email, password }),
      });

      const data = await response.json();

      if (response.ok) {
        this.token = data.token;
        this.user = { id: data.userId, email };
        this.publicKey = data.publicKey;
        localStorage.setItem('tpt_token', this.token);
        localStorage.setItem('tpt_user', JSON.stringify(this.user));
        localStorage.setItem('tpt_public_key', this.publicKey);
        return { success: true };
      } else {
        return { success: false, error: data.error };
      }
    } catch (error) {
      console.error('Registration error:', error);
      return { success: false, error: 'Network error' };
    }
  }

  logout() {
    this.token = null;
    this.user = null;
    this.publicKey = null;
    localStorage.removeItem('tpt_token');
    localStorage.removeItem('tpt_user');
    localStorage.removeItem('tpt_public_key');
  }

  isAuthenticated() {
    return !!this.token;
  }

  getAuthHeaders() {
    return this.token ? { Authorization: `Bearer ${this.token}` } : {};
  }
}

class TPTApp {
  constructor() {
    this.auth = new TPTAuth();
    this.router = new TPTRouter();
    this.init();
  }

  init() {
    this.setupEventListeners();
    this.checkAuthentication();
    this.setupRoutes();
  }

  setupEventListeners() {
    // Modal controls
    const modal = document.getElementById('authModal');
    const loginBtn = document.getElementById('loginBtn');
    const registerBtn = document.getElementById('registerBtn');
    const heroLoginBtn = document.getElementById('heroLoginBtn');
    const heroRegisterBtn = document.getElementById('heroRegisterBtn');
    const closeBtn = document.querySelector('.close');

    [loginBtn, heroLoginBtn].forEach(btn => {
      if (btn) btn.addEventListener('click', () => this.showLoginForm());
    });

    [registerBtn, heroRegisterBtn].forEach(btn => {
      if (btn) btn.addEventListener('click', () => this.showRegisterForm());
    });

    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.hideModal());
    }

    window.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.hideModal();
      }
    });

    // Form switches
    const switchToRegister = document.getElementById('switchToRegister');
    const switchToLogin = document.getElementById('switchToLogin');

    if (switchToRegister) {
      switchToRegister.addEventListener('click', (e) => {
        e.preventDefault();
        this.showRegisterForm();
      });
    }

    if (switchToLogin) {
      switchToLogin.addEventListener('click', (e) => {
        e.preventDefault();
        this.showLoginForm();
      });
    }

    // Form submissions
    const loginForm = document.getElementById('loginFormElement');
    const registerForm = document.getElementById('registerFormElement');

    if (loginForm) {
      loginForm.addEventListener('submit', (e) => this.handleLogin(e));
    }

    if (registerForm) {
      registerForm.addEventListener('submit', (e) => this.handleRegister(e));
    }
  }

  setupRoutes() {
    this.router.addRoute('/', () => this.showHomePage());
    this.router.addRoute('/dashboard', () => this.showDashboard());
    this.router.addRoute('/profile', () => this.showProfile());
  }

  checkAuthentication() {
    if (this.auth.isAuthenticated()) {
      this.showDashboard();
    } else {
      this.showHomePage();
    }
  }

  showHomePage() {
    // Home page is already shown
  }

  showDashboard() {
    if (!this.auth.isAuthenticated()) {
      this.showLoginForm();
      return;
    }
    // Redirect to dashboard page
    window.location.href = '/dashboard';
  }

  showProfile() {
    if (!this.auth.isAuthenticated()) {
      this.showLoginForm();
      return;
    }
    // TODO: Implement profile view
    console.log('Showing profile for user:', this.auth.user);
  }

  showModal() {
    const modal = document.getElementById('authModal');
    if (modal) modal.style.display = 'block';
  }

  hideModal() {
    const modal = document.getElementById('authModal');
    if (modal) modal.style.display = 'none';
  }

  showLoginForm() {
    this.showModal();
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');

    if (loginForm) loginForm.classList.remove('hidden');
    if (registerForm) registerForm.classList.add('hidden');
  }

  showRegisterForm() {
    this.showModal();
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');

    if (registerForm) registerForm.classList.remove('hidden');
    if (loginForm) loginForm.classList.add('hidden');
  }

  async handleLogin(e) {
    e.preventDefault();

    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;

    const result = await this.auth.login(email, password);

    if (result.success) {
      this.hideModal();
      this.showDashboard();
      this.showNotification('Login successful!', 'success');
    } else {
      this.showNotification(result.error, 'error');
    }
  }

  async handleRegister(e) {
    e.preventDefault();

    const username = document.getElementById('registerUsername').value;
    const email = document.getElementById('registerEmail').value;
    const password = document.getElementById('registerPassword').value;
    const confirmPassword = document.getElementById('registerConfirmPassword').value;

    if (password !== confirmPassword) {
      this.showNotification('Passwords do not match', 'error');
      return;
    }

    const result = await this.auth.register(username, email, password);

    if (result.success) {
      this.hideModal();
      this.showDashboard();
      this.showNotification('Registration successful!', 'success');
    } else {
      this.showNotification(result.error, 'error');
    }
  }

  showNotification(message, type = 'info') {
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;

    // Style the notification
    Object.assign(notification.style, {
      position: 'fixed',
      top: '20px',
      right: '20px',
      padding: '1rem',
      borderRadius: '0.375rem',
      color: 'white',
      fontWeight: '500',
      zIndex: '9999',
      maxWidth: '300px',
      wordWrap: 'break-word'
    });

    // Set background color based on type
    const colors = {
      success: '#10b981',
      error: '#ef4444',
      warning: '#f59e0b',
      info: '#3b82f6'
    };
    notification.style.backgroundColor = colors[type] || colors.info;

    // Add to page
    document.body.appendChild(notification);

    // Remove after 5 seconds
    setTimeout(() => {
      if (notification.parentNode) {
        notification.parentNode.removeChild(notification);
      }
    }, 5000);
  }
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  window.tptApp = new TPTApp();
});

// Utility functions
function encryptData(data, publicKey) {
  // TODO: Implement client-side encryption
  return data;
}

function decryptData(encryptedData, privateKey) {
  // TODO: Implement client-side decryption
  return encryptedData;
}

// Export for potential module usage
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TPTAuth, TPTApp, TPTRouter };
}
