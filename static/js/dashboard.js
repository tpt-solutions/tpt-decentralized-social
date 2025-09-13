// TPT Dashboard - Frontend JavaScript

class TPTDashboard {
  constructor() {
    this.auth = new TPTAuth();
    this.currentSection = 'feed';
    this.init();
  }

  init() {
    this.checkAuthentication();
    this.setupEventListeners();
    this.loadUserData();
    this.loadInitialContent();
  }

  checkAuthentication() {
    if (!this.auth.isAuthenticated()) {
      window.location.href = '/';
      return;
    }
  }

  setupEventListeners() {
    // Navigation
    document.querySelectorAll('.nav-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        const section = item.dataset.section;
        this.switchSection(section);
      });
    });

    // Logout
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => this.logout());
    }

    // Feed actions
    const newPostBtn = document.getElementById('newPostBtn');
    const cancelPostBtn = document.getElementById('cancelPostBtn');
    const submitPostBtn = document.getElementById('submitPostBtn');

    if (newPostBtn) newPostBtn.addEventListener('click', () => this.showNewPostForm());
    if (cancelPostBtn) cancelPostBtn.addEventListener('click', () => this.hideNewPostForm());
    if (submitPostBtn) submitPostBtn.addEventListener('click', () => this.submitPost());

    // Settings tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const tab = e.target.dataset.tab;
        this.switchSettingsTab(tab);
      });
    });

    // Settings actions
    this.setupSettingsListeners();
  }

  async loadUserData() {
    try {
      const response = await fetch('/api/user/profile', {
        headers: this.auth.getAuthHeaders()
      });

      if (response.ok) {
        const userData = await response.json();
        this.updateUserInfo(userData);
      }
    } catch (error) {
      console.error('Failed to load user data:', error);
    }
  }

  updateUserInfo(userData) {
    const userName = document.getElementById('userName');
    const userEmail = document.getElementById('userEmail');
    const profileUsername = document.getElementById('profileUsername');
    const profileEmail = document.getElementById('profileEmail');

    if (userName) userName.textContent = userData.username || 'User';
    if (userEmail) userEmail.textContent = userData.email || '';
    if (profileUsername) profileUsername.value = userData.username || '';
    if (profileEmail) profileEmail.value = userData.email || '';
  }

  loadInitialContent() {
    this.loadPosts();
  }

  switchSection(section) {
    // Update navigation
    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.remove('active');
    });
    document.querySelector(`[data-section="${section}"]`).classList.add('active');

    // Update content sections
    document.querySelectorAll('.content-section').forEach(sec => {
      sec.classList.remove('active');
      sec.classList.add('hidden');
    });
    document.getElementById(`${section}Section`).classList.add('active');
    document.getElementById(`${section}Section`).classList.remove('hidden');

    this.currentSection = section;

    // Load section-specific content
    switch (section) {
      case 'feed':
        this.loadPosts();
        break;
      case 'profile':
        this.loadProfile();
        break;
      case 'messages':
        this.loadMessages();
        break;
      case 'communities':
        this.loadCommunities();
        break;
      case 'analytics':
        this.loadAnalytics();
        break;
    }
  }

  async loadPosts() {
    try {
      const response = await fetch('/api/posts', {
        headers: this.auth.getAuthHeaders()
      });

      if (response.ok) {
        const posts = await response.json();
        this.renderPosts(posts);
      }
    } catch (error) {
      console.error('Failed to load posts:', error);
    }
  }

  renderPosts(posts) {
    const postsFeed = document.getElementById('postsFeed');
    if (!postsFeed) return;

    if (posts.length === 0) {
      postsFeed.innerHTML = '<p class="no-content">No posts yet. Be the first to share something!</p>';
      return;
    }

    postsFeed.innerHTML = posts.map(post => `
      <div class="post-card">
        <div class="post-header">
          <div class="post-author">
            <img src="${post.authorAvatar || '/static/images/default-avatar.png'}" alt="Avatar" class="post-avatar">
            <div>
              <h4>${post.authorName}</h4>
              <span class="post-time">${this.formatTime(post.createdAt)}</span>
            </div>
          </div>
        </div>
        <div class="post-content">
          <p>${post.content}</p>
          ${post.media ? `<img src="${post.media}" alt="Post media" class="post-media">` : ''}
        </div>
        <div class="post-actions">
          <button class="action-btn" onclick="dashboard.likePost(${post.id})">
            ❤️ ${post.likes || 0}
          </button>
          <button class="action-btn" onclick="dashboard.commentPost(${post.id})">
            💬 ${post.comments || 0}
          </button>
          <button class="action-btn" onclick="dashboard.sharePost(${post.id})">
            🔗 Share
          </button>
        </div>
      </div>
    `).join('');
  }

  async loadProfile() {
    // Profile data is already loaded in loadUserData
    // Additional profile loading logic can go here
  }

  async loadMessages() {
    try {
      const response = await fetch('/api/messages', {
        headers: this.auth.getAuthHeaders()
      });

      if (response.ok) {
        const messages = await response.json();
        this.renderMessages(messages);
      }
    } catch (error) {
      console.error('Failed to load messages:', error);
    }
  }

  renderMessages(messages) {
    const conversationsList = document.getElementById('conversationsList');
    if (!conversationsList) return;

    if (messages.length === 0) {
      conversationsList.innerHTML = '<p>No conversations yet.</p>';
      return;
    }

    conversationsList.innerHTML = messages.map(conversation => `
      <div class="conversation-item" onclick="dashboard.openConversation(${conversation.id})">
        <img src="${conversation.avatar || '/static/images/default-avatar.png'}" alt="Avatar" class="conversation-avatar">
        <div class="conversation-info">
          <h4>${conversation.name}</h4>
          <p>${conversation.lastMessage}</p>
          <span class="conversation-time">${this.formatTime(conversation.lastMessageTime)}</span>
        </div>
      </div>
    `).join('');
  }

  async loadCommunities() {
    try {
      const response = await fetch('/api/communities', {
        headers: this.auth.getAuthHeaders()
      });

      if (response.ok) {
        const communities = await response.json();
        this.renderCommunities(communities);
      }
    } catch (error) {
      console.error('Failed to load communities:', error);
    }
  }

  renderCommunities(communities) {
    const communitiesGrid = document.querySelector('.communities-grid');
    if (!communitiesGrid) return;

    if (communities.length === 0) {
      communitiesGrid.innerHTML = '<p>No communities yet. Create your first community!</p>';
      return;
    }

    communitiesGrid.innerHTML = communities.map(community => `
      <div class="community-card">
        <div class="community-header">
          <h3>${community.name}</h3>
          <p>${community.description}</p>
        </div>
        <div class="community-stats">
          <span>${community.members} members</span>
          <span>${community.posts} posts</span>
        </div>
        <button class="btn-primary" onclick="dashboard.joinCommunity(${community.id})">
          ${community.isMember ? 'Leave' : 'Join'}
        </button>
      </div>
    `).join('');
  }

  async loadAnalytics() {
    try {
      const response = await fetch('/api/analytics', {
        headers: this.auth.getAuthHeaders()
      });

      if (response.ok) {
        const analytics = await response.json();
        this.updateAnalytics(analytics);
      }
    } catch (error) {
      console.error('Failed to load analytics:', error);
    }
  }

  updateAnalytics(analytics) {
    const totalViews = document.getElementById('totalViews');
    const totalLikes = document.getElementById('totalLikes');
    const newFollowers = document.getElementById('newFollowers');
    const engagementRate = document.getElementById('engagementRate');

    if (totalViews) totalViews.textContent = analytics.totalViews || 0;
    if (totalLikes) totalLikes.textContent = analytics.totalLikes || 0;
    if (newFollowers) newFollowers.textContent = analytics.newFollowers || 0;
    if (engagementRate) engagementRate.textContent = `${analytics.engagementRate || 0}%`;
  }

  showNewPostForm() {
    const form = document.getElementById('newPostForm');
    if (form) form.classList.remove('hidden');
  }

  hideNewPostForm() {
    const form = document.getElementById('newPostForm');
    if (form) form.classList.add('hidden');
  }

  async submitPost() {
    const content = document.getElementById('postContent').value;
    const isPublic = document.getElementById('isPublicPost').checked;

    if (!content.trim()) {
      this.showNotification('Please enter some content', 'error');
      return;
    }

    try {
      const response = await fetch('/api/posts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.auth.getAuthHeaders()
        },
        body: JSON.stringify({ content, isPublic })
      });

      if (response.ok) {
        this.hideNewPostForm();
        document.getElementById('postContent').value = '';
        this.loadPosts(); // Refresh feed
        this.showNotification('Post created successfully!', 'success');
      } else {
        const error = await response.json();
        this.showNotification(error.error || 'Failed to create post', 'error');
      }
    } catch (error) {
      console.error('Failed to submit post:', error);
      this.showNotification('Network error', 'error');
    }
  }

  switchSettingsTab(tab) {
    // Update tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.classList.remove('active');
    });
    document.querySelector(`[data-tab="${tab}"]`).classList.add('active');

    // Update tab content
    document.querySelectorAll('.settings-tab').forEach(tabContent => {
      tabContent.classList.remove('active');
      tabContent.classList.add('hidden');
    });
    document.getElementById(`${tab}Tab`).classList.add('active');
    document.getElementById(`${tab}Tab`).classList.remove('hidden');
  }

  setupSettingsListeners() {
    // Privacy settings
    const profileVisibility = document.getElementById('profileVisibility');
    const showOnlineStatus = document.getElementById('showOnlineStatus');
    const allowMessages = document.getElementById('allowMessages');

    [profileVisibility, showOnlineStatus, allowMessages].forEach(setting => {
      if (setting) {
        setting.addEventListener('change', () => this.updatePrivacySettings());
      }
    });

    // Security actions
    const changePasswordBtn = document.getElementById('changePasswordBtn');
    const downloadKeysBtn = document.getElementById('downloadKeysBtn');
    const deleteAccountBtn = document.getElementById('deleteAccountBtn');

    if (changePasswordBtn) changePasswordBtn.addEventListener('click', () => this.showChangePasswordForm());
    if (downloadKeysBtn) downloadKeysBtn.addEventListener('click', () => this.downloadPrivateKeys());
    if (deleteAccountBtn) deleteAccountBtn.addEventListener('click', () => this.confirmDeleteAccount());
  }

  async updatePrivacySettings() {
    const settings = {
      profileVisibility: document.getElementById('profileVisibility').checked,
      showOnlineStatus: document.getElementById('showOnlineStatus').checked,
      allowMessages: document.getElementById('allowMessages').checked
    };

    try {
      const response = await fetch('/api/user/privacy', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...this.auth.getAuthHeaders()
        },
        body: JSON.stringify(settings)
      });

      if (response.ok) {
        this.showNotification('Privacy settings updated', 'success');
      }
    } catch (error) {
      console.error('Failed to update privacy settings:', error);
      this.showNotification('Failed to update settings', 'error');
    }
  }

  logout() {
    this.auth.logout();
    window.location.href = '/';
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

  formatTime(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;

    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;

    return date.toLocaleDateString();
  }

  // Placeholder methods for future implementation
  likePost(postId) {
    console.log('Like post:', postId);
    // TODO: Implement like functionality
  }

  commentPost(postId) {
    console.log('Comment on post:', postId);
    // TODO: Implement comment functionality
  }

  sharePost(postId) {
    console.log('Share post:', postId);
    // TODO: Implement share functionality
  }

  openConversation(conversationId) {
    console.log('Open conversation:', conversationId);
    // TODO: Implement conversation opening
  }

  joinCommunity(communityId) {
    console.log('Join community:', communityId);
    // TODO: Implement community joining
  }

  showChangePasswordForm() {
    console.log('Show change password form');
    // TODO: Implement change password
  }

  downloadPrivateKeys() {
    console.log('Download private keys');
    // TODO: Implement key download
  }

  confirmDeleteAccount() {
    if (confirm('Are you sure you want to delete your account? This action cannot be undone.')) {
      console.log('Delete account confirmed');
      // TODO: Implement account deletion
    }
  }
}

// Initialize dashboard when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  window.dashboard = new TPTDashboard();
});
