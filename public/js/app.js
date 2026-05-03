// State
let currentUser = null; // { id, name, email, status, role }
let incidents = [];

// Google Maps State
let mapsApiKey = null;
let reportMap = null;
let reportMarker = null;
let reportPlaceAutoEl = null;
let mapsScriptLoaded = false;
let mapsScriptLoading = false;

// DOM Elements
const incidentsList = document.getElementById('incidents-list');
const incidentCount = document.getElementById('incident-count');
const userInfo = document.getElementById('user-info');
const authActions = document.getElementById('auth-actions');
const userNameDisplay = document.getElementById('user-name-display');
const userStatusBadge = document.getElementById('user-status-badge');
const btnLogout = document.getElementById('btn-logout');
const btnAdminPanel = document.getElementById('btn-admin-panel');
const btnMyReports = document.getElementById('btn-my-reports');

// Initialization
document.addEventListener('DOMContentLoaded', () => {
    // Fetch app config (API keys etc.)
    fetchConfig();

    // Check if user is logged in (from localStorage)
    const storedUser = sessionStorage.getItem('neighborhood_user');
    if (storedUser) {
        currentUser = JSON.parse(storedUser);
        updateNavUI();
        checkUserStatus(); // Verify latest status from server
    }
    
    // Fetch initial incidents
    fetchIncidents();

    // Clear report errors when user starts typing
    const reportForm = document.getElementById('form-report');
    if (reportForm) {
        reportForm.addEventListener('input', () => {
            document.getElementById('report-error').textContent = '';
        });
    }
});

// Logout Listener
btnLogout.addEventListener('click', () => {
    currentUser = null;
    sessionStorage.removeItem('neighborhood_user');
    updateNavUI();
    showToast('Logged out successfully');
});

// Admin Panel Listener
btnAdminPanel.addEventListener('click', () => {
    openModal('admin-modal');
    loadPendingUsers();
});

// --- UI Helpers ---

function updateNavUI() {
    if (currentUser) {
        userInfo.classList.remove('hidden');
        authActions.classList.add('hidden');
        
        userNameDisplay.textContent = `Hello, ${currentUser.name}`;
        userStatusBadge.textContent = currentUser.status;
        userStatusBadge.className = `badge ${currentUser.status}`;
        
        if (currentUser.role === 'admin') {
            btnAdminPanel.classList.remove('hidden');
            btnMyReports.classList.add('hidden');
            userStatusBadge.textContent = 'Admin';
            userStatusBadge.className = 'badge admin';
        } else {
            btnAdminPanel.classList.add('hidden');
            // Only show My Reports if validated
            if (currentUser.status === 'validated') {
                btnMyReports.classList.remove('hidden');
            } else {
                btnMyReports.classList.add('hidden');
            }
        }
    } else {
        userInfo.classList.add('hidden');
        authActions.classList.remove('hidden');
    }
}

function openModal(modalId) {
    document.getElementById(modalId).classList.add('active');
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.remove('active');
    
    // Clear forms if closing login/register
    if (modalId === 'login-modal') document.getElementById('form-login').reset();
    if (modalId === 'register-modal') document.getElementById('form-register').reset();
    if (modalId === 'report-modal') {
        document.getElementById('form-report').reset();
        if (reportMarker) reportMarker.setVisible(false);
        const coordEl = document.getElementById('inc-coordinates');
        if (coordEl) coordEl.value = '';
        if (reportPlaceAutoEl) reportPlaceAutoEl.value = '';
        document.getElementById('inc-location').value = '';
    }
}

// Close modals when clicking outside
window.onclick = function(event) {
    if (event.target.classList.contains('modal')) {
        event.target.classList.remove('active');
    }
}

function showToast(message, isError = false) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    
    if (isError) {
        toast.classList.add('error');
    } else {
        toast.classList.remove('error');
    }
    
    toast.classList.add('show');
    
    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

// --- Auth API Calls ---

async function handleRegister(event) {
    event.preventDefault();
    const name = document.getElementById('reg-name').value;
    const email = document.getElementById('reg-email').value;
    const password = document.getElementById('reg-password').value;
    const errorEl = document.getElementById('reg-error');
    
    try {
        const response = await fetch('/api/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            showToast('Registration successful! Please login.');
            closeModal('register-modal');
            openModal('login-modal');
        } else {
            errorEl.textContent = data.error || 'Registration failed';
        }
    } catch (err) {
        errorEl.textContent = 'Network error. Please try again.';
    }
}

async function handleLogin(event) {
    event.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    const errorEl = document.getElementById('login-error');
    
    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            currentUser = data.user;
            sessionStorage.setItem('neighborhood_user', JSON.stringify(currentUser));
            updateNavUI();
            closeModal('login-modal');
            showToast('Logged in successfully');
        } else {
            errorEl.textContent = data.error || 'Login failed';
        }
    } catch (err) {
        errorEl.textContent = 'Network error. Please try again.';
    }
}

// Check current user status from server (to sync admin approvals)
async function checkUserStatus() {
    if (!currentUser) return;
    
    try {
        const response = await fetch(`/api/users/status?email=${encodeURIComponent(currentUser.email)}`);
        if (response.ok) {
            const data = await response.json();
            
            // If status or role has changed, update local state
            if (data.status !== currentUser.status || data.role !== currentUser.role) {
                currentUser.status = data.status;
                currentUser.role = data.role;
                sessionStorage.setItem('neighborhood_user', JSON.stringify(currentUser));
                updateNavUI();
                console.log('User status synced with server');
            }
        }
    } catch (err) {
        console.error('Failed to sync user status', err);
    }
}

// Admin - Load Pending Users
async function loadPendingUsers() {
    const listEl = document.getElementById('pending-users-list');
    const msgEl = document.getElementById('admin-msg');
    msgEl.textContent = '';

    // Spin the refresh icon
    const refreshBtn = document.getElementById('btn-refresh-pending');
    refreshBtn.disabled = true;
    refreshBtn.innerHTML = '<i class="fa-solid fa-rotate-right fa-spin"></i> Refreshing...';

    listEl.innerHTML = '<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i> Loading pending requests...</div>';

    try {
        const response = await fetch('/api/admin/pending-users');
        const users = await response.json();

        if (users.length === 0) {
            listEl.innerHTML = '<div class="empty-state" style="padding:24px 0;"><i class="fa-solid fa-circle-check" style="font-size:2rem;margin-bottom:10px;opacity:0.5"></i><p>No pending requests. All caught up!</p></div>';
        } else {
            listEl.innerHTML = users.map(u => `
                <div class="pending-user-row" id="row-${u.id}">
                    <div class="pending-user-info">
                        <span class="pending-user-name">${escapeHTML(u.name)}</span>
                        <span class="pending-user-email">${escapeHTML(u.email)}</span>
                    </div>
                    <button class="btn btn-primary" style="padding:6px 14px;font-size:0.85rem;"
                        onclick="adminValidateUser('${escapeHTML(u.email)}', '${u.id}')">
                        <i class="fa-solid fa-user-check"></i> Approve
                    </button>
                </div>
            `).join('');
        }
    } catch (err) {
        listEl.innerHTML = '<div class="empty-state">Failed to load requests.</div>';
    } finally {
        refreshBtn.disabled = false;
        refreshBtn.innerHTML = '<i class="fa-solid fa-rotate-right"></i> Refresh';
    }
}

// Admin - Validate a specific user
async function adminValidateUser(email, userId) {
    const msgEl = document.getElementById('admin-msg');
    msgEl.textContent = '';

    try {
        const response = await fetch('/api/admin/validate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });

        const data = await response.json();

        if (response.ok) {
            // Remove approved row from the list immediately
            const row = document.getElementById(`row-${userId}`);
            if (row) {
                row.style.opacity = '0';
                row.style.transition = 'opacity 0.3s';
                setTimeout(() => { row.remove(); checkEmptyPendingList(); }, 300);
            }
            msgEl.style.color = 'var(--success)';
            msgEl.textContent = `✓ ${email} has been approved!`;
        } else {
            msgEl.style.color = 'var(--danger)';
            msgEl.textContent = data.error || 'Failed to validate user';
        }
    } catch (err) {
        msgEl.style.color = 'var(--danger)';
        msgEl.textContent = 'Network error.';
    }
}

// Show empty state if no more rows remain
function checkEmptyPendingList() {
    const listEl = document.getElementById('pending-users-list');
    if (listEl && listEl.children.length === 0) {
        listEl.innerHTML = '<div class="empty-state" style="padding:24px 0;"><i class="fa-solid fa-circle-check" style="font-size:2rem;margin-bottom:10px;opacity:0.5"></i><p>No pending requests. All caught up!</p></div>';
    }
}

// --- My Reports ---

function openMyReports() {
    openModal('my-reports-modal');
    fetchMyReports();
}

async function fetchMyReports() {
    const listEl = document.getElementById('my-reports-list');
    listEl.innerHTML = '<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i> Loading your reports...</div>';

    try {
        const response = await fetch(`/api/incidents/my?email=${encodeURIComponent(currentUser.email)}`);
        const myIncidents = await response.json();

        if (myIncidents.length === 0) {
            listEl.innerHTML = '<div class="empty-state" style="padding:24px 0;"><i class="fa-solid fa-file-circle-xmark" style="font-size:2rem;margin-bottom:10px;opacity:0.5"></i><p>You have not reported any incidents yet.</p></div>';
            return;
        }

        listEl.innerHTML = myIncidents.map(inc => {
            const date = new Date(inc.timestamp);
            const dateStr = date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const isSolved = inc.status === 'solved';
            return `
                <div class="my-report-card ${isSolved ? 'solved' : ''}">
                    <div class="my-report-header">
                        <div>
                            <span class="my-report-title">${escapeHTML(inc.title)}</span>
                            <span class="my-report-meta">${escapeHTML(inc.type)} &bull; ${escapeHTML(inc.location)} &bull; ${dateStr}</span>
                        </div>
                        <span class="status-badge ${inc.status}">
                            ${isSolved ? '<i class="fa-solid fa-circle-check"></i> Solved' : '<i class="fa-solid fa-clock"></i> Pending'}
                        </span>
                    </div>
                    ${inc.adminFeedback ? `<div class="feedback-display"><i class="fa-solid fa-comment-dots"></i> <strong>Admin:</strong> ${escapeHTML(inc.adminFeedback)}</div>` : ''}
                </div>
            `;
        }).join('');
    } catch (err) {
        listEl.innerHTML = '<div class="empty-state">Failed to load reports.</div>';
    }
}

// --- Admin Case Status ---

async function updateIncidentStatus(id, newStatus, feedbackElId) {
    const feedbackEl = document.getElementById(feedbackElId);
    const feedback = feedbackEl ? feedbackEl.value : '';

    try {
        const response = await fetch(`/api/incidents/${id}/status`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus, feedback })
        });

        if (response.ok) {
            showToast(newStatus === 'solved' ? '✅ Case marked as solved!' : '🔄 Case reopened.');
            fetchIncidents(); // Refresh feed
        } else {
            showToast('Failed to update status.', true);
        }
    } catch (err) {
        showToast('Network error.', true);
    }
}

// --- Incident API Calls ---

function checkAuthAndReport() {
    if (!currentUser) {
        openModal('login-modal');
        showToast('Please log in to report an incident', true);
        return;
    }
    
    if (currentUser.role !== 'admin' && currentUser.status !== 'validated') {
        showToast('Your account is pending admin validation before you can report.', true);
        return;
    }
    
    openModal('report-modal');
    // Initialize/reveal map after modal is visible
    setTimeout(initReportMap, 100);
}

async function handleReportIncident(event) {
    event.preventDefault();
    
    const title = document.getElementById('inc-title').value;
    const type = document.getElementById('inc-type').value;
    let location = document.getElementById('inc-location').value;
    
    // If hidden input is empty, try to grab value directly from the autocomplete component
    if (!location && reportPlaceAutoEl && reportPlaceAutoEl.value) {
        location = reportPlaceAutoEl.value;
    }

    const description = document.getElementById('inc-desc').value;
    const errorEl = document.getElementById('report-error');

    if (!location) {
        errorEl.textContent = 'Please select a location from the suggestions or enter an address.';
        return;
    }

    // Parse coordinates if a map pin was already placed
    const coordsRaw = document.getElementById('inc-coordinates').value;
    let coordinates = null;
    if (coordsRaw) {
        const [lat, lng] = coordsRaw.split(',').map(Number);
        coordinates = { lat, lng };
    }

    // NEW: If we have a location text but no coordinates (manual entry), try to geocode it
    if (location && !coordinates && mapsScriptLoaded) {
        try {
            const geocoder = new google.maps.Geocoder();
            const geocodeResponse = await new Promise((resolve) => {
                geocoder.geocode({ address: location }, (results, status) => {
                    if (status === 'OK' && results[0]) resolve(results[0]);
                    else resolve(null);
                });
            });

            if (geocodeResponse) {
                const geoLoc = geocodeResponse.geometry.location;
                coordinates = { lat: geoLoc.lat(), lng: geoLoc.lng() };
                console.log("📍 Manual entry geocoded to:", coordinates);
            }
        } catch (err) {
            console.error("Geocoding failed:", err);
        }
    }
    
    try {
        const response = await fetch('/api/incidents', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                title, type, location, description, 
                reportedByEmail: currentUser.email,
                coordinates
            })
        });
        const data = await response.json();
        if (response.ok) {
            showToast('Incident reported successfully');
            closeModal('report-modal');
            fetchIncidents();
        } else {
            errorEl.textContent = data.error || 'Failed to report incident';
        }
    } catch (err) {
        errorEl.textContent = 'Network error.';
    }
}

async function fetchIncidents() {
    const typeFilter = document.getElementById('filter-type').value;
    const locFilter = document.getElementById('filter-location').value;
    
    incidentsList.innerHTML = `<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i> Loading...</div>`;
    
    let url = '/api/incidents?';
    if (typeFilter !== 'all') url += `type=${typeFilter}&`;
    if (locFilter) url += `location=${encodeURIComponent(locFilter)}`;
    
    try {
        const response = await fetch(url);
        incidents = await response.json();
        renderIncidents();
    } catch (err) {
        incidentsList.innerHTML = `<div class="empty-state">Failed to load incidents.</div>`;
    }
}

// --- Rendering ---

function renderIncidents() {
    incidentCount.textContent = `${incidents.length} incident${incidents.length !== 1 ? 's' : ''} found`;
    
    if (incidents.length === 0) {
        incidentsList.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-shield-cat" style="font-size: 3rem; margin-bottom: 16px; opacity: 0.5;"></i>
                <h3>No incidents reported</h3>
                <p>It's quiet in the neighborhood. Stay safe!</p>
            </div>
        `;
        return;
    }
    
    const isAdmin = currentUser?.role === 'admin';

    incidentsList.innerHTML = incidents.map(incident => {
        const date = new Date(incident.timestamp);
        const dateString = date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
        const isSolved = incident.status === 'solved';
        const feedbackElId = `feedback-${incident.id}`;
        
        return `
            <div class="incident-card type-${incident.type}">
                <div class="incident-header">
                    <div>
                        <h3 class="incident-title">${escapeHTML(incident.title)}</h3>
                        <div class="incident-meta">
                            <span><i class="fa-solid fa-location-dot"></i> ${escapeHTML(incident.location)}</span>
                            <span><i class="fa-regular fa-clock"></i> ${dateString}</span>
                        </div>
                    </div>
                    <span class="incident-type-tag">${incident.type}</span>
                </div>
                <div class="incident-desc">
                    ${escapeHTML(incident.description)}
                </div>
                ${incident.adminFeedback ? `
                <div class="feedback-display">
                    <i class="fa-solid fa-comment-dots"></i> <strong>Admin:</strong> ${escapeHTML(incident.adminFeedback)}
                </div>` : ''}
                ${isAdmin ? `
                <div class="admin-controls">
                    <textarea id="${feedbackElId}" class="admin-feedback-input" placeholder="Add feedback for this case...">${escapeHTML(incident.adminFeedback || '')}</textarea>
                    <div class="admin-controls-footer">
                        <span class="status-badge ${incident.status}">
                            ${isSolved ? '<i class="fa-solid fa-circle-check"></i> Solved' : '<i class="fa-solid fa-clock"></i> Pending'}
                        </span>
                        <button class="btn ${isSolved ? 'btn-secondary' : 'btn-success'}" 
                            onclick="updateIncidentStatus('${incident.id}', '${isSolved ? 'pending' : 'solved'}', '${feedbackElId}')">
                            ${isSolved 
                                ? '<i class="fa-solid fa-rotate-left"></i> Reopen' 
                                : '<i class="fa-solid fa-circle-check"></i> Mark Solved'}
                        </button>
                    </div>
                </div>` : `
                <div class="incident-footer">
                    <span>Reported by: ${escapeHTML(incident.reportedBy)}</span>
                    <span class="status-badge ${incident.status}">
                        ${isSolved ? '<i class="fa-solid fa-circle-check"></i> Solved' : '<i class="fa-solid fa-clock"></i> Pending'}
                    </span>
                </div>`}
            </div>
        `;
    }).join('');
}

// Basic HTML Sanitizer to prevent XSS
function escapeHTML(str) {
    return str.replace(/[&<>'"]/g, 
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}

// =============================================================
// --- Google Maps Integration ---
// =============================================================

async function fetchConfig() {
    try {
        const res = await fetch('/api/config');
        const data = await res.json();
        mapsApiKey = data.mapsApiKey;
        console.log("📍 Maps Config Loaded:", mapsApiKey ? "Key Received" : "Key MISSING");
    } catch (e) {
        console.error('Failed to fetch app config:', e);
    }
}

function initReportMap() {
    if (!mapsApiKey) return;
    if (mapsScriptLoaded) { setupMap(); return; }
    if (mapsScriptLoading) return;
    mapsScriptLoading = true;
    const script = document.createElement('script');
    // Added 'marker' library for AdvancedMarkerElement
    script.src = `https://maps.googleapis.com/maps/api/js?key=${mapsApiKey}&v=weekly&libraries=places,marker&callback=onMapsLoaded&loading=async`;
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
}

// Called automatically by Maps SDK once loaded
window.onMapsLoaded = function () {
    mapsScriptLoaded = true;
    setupMap();
};

function setupMap() {
    const mapEl = document.getElementById('incident-map');
    if (!mapEl) return;

    if (!reportMap) {
        mapEl.innerHTML = '';
        reportMap = new google.maps.Map(mapEl, {
            center: { lat: 20.5937, lng: 78.9629 }, // India default
            zoom: 5,
            disableDefaultUI: true,
            zoomControl: true,
            mapId: 'DEMO_MAP_ID' // Required for AdvancedMarkerElement
        });

        const pin = new google.maps.marker.PinElement({
            background: "#6366f1",
            borderColor: "#ffffff",
            glyphColor: "#ffffff",
        });

        reportMarker = new google.maps.marker.AdvancedMarkerElement({
            map: reportMap,
            gmpDraggable: true,
            position: { lat: 20.5937, lng: 78.9629 },
            content: pin
        });
        
        reportMarker.element.style.display = 'none';

        reportMarker.addListener('dragend', (event) => {
            const lat = event.latLng.lat();
            const lng = event.latLng.lng();
            new google.maps.Geocoder().geocode({ location: { lat, lng } }, (results, status) => {
                if (status === 'OK' && results[0]) {
                    document.getElementById('inc-location').value = results[0].formatted_address;
                }
                document.getElementById('inc-coordinates').value = `${lat},${lng}`;
            });
        });
    }

    // Auto-detect current location (Runs every time the modal is opened)
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition((position) => {
            const pos = {
                lat: position.coords.latitude,
                lng: position.coords.longitude
            };
            
            reportMap.setCenter(pos);
            reportMap.setZoom(17); 
            reportMarker.position = pos;
            reportMarker.element.style.display = 'block';
            
            document.getElementById('inc-coordinates').value = `${pos.lat},${pos.lng}`;
            
            // Reverse geocode to fill address field
            new google.maps.Geocoder().geocode({ location: pos }, (results, status) => {
                if (status === 'OK' && results[0]) {
                    document.getElementById('inc-location').value = results[0].formatted_address;
                }
            });
        }, (error) => {
            console.warn("Geolocation failed:", error.message);
        });
    }

    if (!reportPlaceAutoEl) {
        // Swap standard input for the new Web Component
        const fallback = document.getElementById('location-fallback');
        const fallbackInput = document.getElementById('inc-location');
        fallback.style.display = 'none';
        fallbackInput.removeAttribute('required');
        
        const container = document.getElementById('place-autocomplete-container');
        container.style.display = 'block';

        reportPlaceAutoEl = new google.maps.places.PlaceAutocompleteElement();
        reportPlaceAutoEl.id = 'place-autocomplete-input';
        container.appendChild(reportPlaceAutoEl);

        // Clear error and sync manual text when typing in the autocomplete box
        reportPlaceAutoEl.addEventListener('input', (e) => {
            document.getElementById('report-error').textContent = '';
            // Update hidden input with manual text so validation passes
            // Note: .value is often available on the component host mirroring the input
            const manualValue = e.target.value;
            if (manualValue) {
                document.getElementById('inc-location').value = manualValue;
            }
        });

        reportPlaceAutoEl.addEventListener('gmp-placeselect', async ({ place }) => {
            await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] });
            const lat = place.location.lat();
            const lng = place.location.lng();
            reportMap.setCenter(place.location);
            reportMap.setZoom(16);
            reportMarker.position = place.location;
            reportMarker.element.style.display = 'block';
            document.getElementById('inc-location').value = place.formattedAddress || place.displayName || '';
            document.getElementById('inc-coordinates').value = `${lat},${lng}`;
        });
    }
}

// Dark theme for the embedded map
const DARK_MAP_STYLES = [
    { elementType: 'geometry',               stylers: [{ color: '#1e293b' }] },
    { elementType: 'labels.text.stroke',     stylers: [{ color: '#0f172a' }] },
    { elementType: 'labels.text.fill',       stylers: [{ color: '#94a3b8' }] },
    { featureType: 'road',           elementType: 'geometry',        stylers: [{ color: '#334155' }] },
    { featureType: 'road',           elementType: 'geometry.stroke', stylers: [{ color: '#1e293b' }] },
    { featureType: 'road.highway',   elementType: 'geometry',        stylers: [{ color: '#475569' }] },
    { featureType: 'road',           elementType: 'labels.text.fill',stylers: [{ color: '#cbd5e1' }] },
    { featureType: 'water',          elementType: 'geometry',        stylers: [{ color: '#0f172a' }] },
    { featureType: 'water',          elementType: 'labels.text.fill',stylers: [{ color: '#475569' }] },
    { featureType: 'poi',            elementType: 'geometry',        stylers: [{ color: '#1e293b' }] },
    { featureType: 'poi',            elementType: 'labels.text.fill',stylers: [{ color: '#64748b' }] },
    { featureType: 'poi.park',       elementType: 'geometry',        stylers: [{ color: '#162032' }] },
    { featureType: 'transit',        elementType: 'geometry',        stylers: [{ color: '#334155' }] },
    { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#334155' }] },
    { featureType: 'administrative.land_parcel', elementType: 'labels.text.fill', stylers: [{ color: '#64748b' }] },
];