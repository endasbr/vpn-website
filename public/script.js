// public/script.js
document.addEventListener('DOMContentLoaded', function () {
    // Elements
    const mobileMenuBtn = document.getElementById('mobileMenuBtn');
    const mobileMenu = document.getElementById('mobileMenu');
    const createAccountModal = document.getElementById('createAccountModal');
    const successModal = document.getElementById('successModal');
    const loadingOverlay = document.getElementById('loadingOverlay');
    const createAccountForm = document.getElementById('createAccountForm');
    const serviceOptions = document.querySelectorAll('.service-option');
    const serviceTypeInput = document.getElementById('serviceType');
    const serverSelect = document.getElementById('serverSelect');

    // Toggle Mobile Menu
    mobileMenuBtn?.addEventListener('click', () => {
        mobileMenu.classList.toggle('active');
    });

    // Close Modals
    document.querySelectorAll('.close-modal, .close-success').forEach(btn => {
        btn.addEventListener('click', () => {
            createAccountModal.classList.remove('active');
            successModal.classList.remove('active');
        });
    });

    // Open Create Account Modal
    document.querySelectorAll('#createAccountBtn, #heroCreateBtn, #ctaCreateBtn, .btn-mobile-create, .btn-service').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const service = btn.dataset.service || 'v2ray';
            setService(service);
            createAccountModal.classList.add('active');
            fetchServers(service);
        });
    });

    // Handle Service Selection in Modal
    serviceOptions.forEach(opt => {
        opt.addEventListener('click', () => {
            const service = opt.dataset.service;
            setService(service);
            fetchServers(service);
        });
    });

    function setService(service) {
        serviceTypeInput.value = service;
        serviceOptions.forEach(opt => {
            opt.classList.toggle('active', opt.dataset.service === service);
        });
    }

    // Fetch Servers for Select
    async function fetchServers(type) {
        try {
            const response = await fetch('/api/servers');
            const data = await response.json();
            if (data.success && data.data[type]) {
                serverSelect.innerHTML = '<option value="auto">🌍 Auto Select (Recommended)</option>' +
                    data.data[type].map(s => `<option value="${s.id}">${s.location} - Load: ${s.load}%</option>`).join('');
            }
        } catch (err) {
            console.error('Error fetching servers:', err);
        }
    }

    // Form Submission
    createAccountForm?.addEventListener('submit', async function (e) {
        e.preventDefault();

        const formData = {
            serviceType: serviceTypeInput.value,
            serverId: serverSelect.value,
            username: this.querySelector('[name="username"]').value
        };

        // UI State
        createAccountModal.classList.remove('active');
        loadingOverlay.classList.add('active');

        try {
            const response = await fetch('/api/create-account', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            });

            const result = await response.json();

            // Simulate a short processing time for a "premium" feel, but not too long
            setTimeout(() => {
                loadingOverlay.classList.remove('active');
                if (result.success) {
                    showSuccess(result.data);
                } else {
                    alert('Error: ' + result.message);
                }
            }, 800);

        } catch (error) {
            loadingOverlay.classList.remove('active');
            alert('Failed to connect to server.');
        }
    });

    function showSuccess(data) {
        const details = document.getElementById('accountDetails');
        details.innerHTML = `
            <div class="detail-row">
                <span class="detail-label">Service</span>
                <span class="detail-value">${data.serviceType.toUpperCase()}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Server</span>
                <span class="detail-value">${data.server.location}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Username</span>
                <span class="detail-value">${data.credentials.username}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Password</span>
                <span class="detail-value">${data.credentials.password}</span>
            </div>
            <div class="detail-row" style="border: none;">
                <span class="detail-label">Expiry</span>
                <span class="detail-value">${new Date(data.expiryDate).toLocaleDateString()}</span>
            </div>
        `;

        // Store config for global copy function
        window.currentConfig = data.config.vlessLink || data.config.trojanLink || data.config.config || "VPN Config Data";

        successModal.classList.add('active');
    }

    // FAQ Accordion
    document.querySelectorAll('.faq-question').forEach(q => {
        q.addEventListener('click', () => {
            q.parentElement.classList.toggle('active');
        });
    });

    // Animation on Scroll
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
            }
        });
    }, { threshold: 0.1 });

    document.querySelectorAll('.animate-on-scroll').forEach(el => observer.observe(el));
});

// Global copy function
window.copyConfig = function () {
    if (window.currentConfig) {
        navigator.clipboard.writeText(window.currentConfig);
        alert('Configuration copied to clipboard!');
    }
};