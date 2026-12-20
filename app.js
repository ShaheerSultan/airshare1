class AirShareApp {
    constructor() {
        this.currentTheme = localStorage.getItem('theme') || 'dark';
        this.init();
    }

    async init() {
        this.setupTheme();
        this.setupEventListeners();
        await this.listenToFiles();
        this.updateConnectionStatus(true);
    }

    setupTheme() {
        document.documentElement.setAttribute('data-theme', this.currentTheme);
        const themeIcon = document.getElementById('themeToggle').querySelector('i');
        themeIcon.className = this.currentTheme === 'dark' ? 'fas fa-moon' : 'fas fa-sun';
    }

    setupEventListeners() {
        document.getElementById('themeToggle').addEventListener('click', () => {
            this.currentTheme = this.currentTheme === 'dark' ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', this.currentTheme);
            localStorage.setItem('theme', this.currentTheme);
            const themeIcon = document.getElementById('themeToggle').querySelector('i');
            themeIcon.className = this.currentTheme === 'dark' ? 'fas fa-moon' : 'fas fa-sun';
        });

        document.getElementById('qrBtn').addEventListener('click', () => {
            this.showQRCode();
        });

        document.getElementById('fileInput').addEventListener('change', (e) => {
            this.handleFileUpload(e.target.files);
            e.target.value = '';
        });

        const dropArea = document.getElementById('dropArea');
        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(e => {
            dropArea.addEventListener(e, ev => { ev.preventDefault(); ev.stopPropagation(); });
        });
        ['dragenter', 'dragover'].forEach(e => {
            dropArea.addEventListener(e, () => dropArea.classList.add('drag-over'));
        });
        ['dragleave', 'drop'].forEach(e => {
            dropArea.addEventListener(e, () => dropArea.classList.remove('drag-over'));
        });
        dropArea.addEventListener('drop', (e) => {
            this.handleFileUpload(e.dataTransfer.files);
        });
    }

    // ============================================
    // SUPABASE REALTIME - Files load + listen
    // ============================================
    async listenToFiles() {
        const filesGrid = document.getElementById('filesGrid');

        const { data, error } = await sbClient
            .from('files')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) {
            console.error('Load error:', error);
            this.updateConnectionStatus(false);
            this.showEmptyState();
            return;
        }

        filesGrid.innerHTML = '';
        if (!data || data.length === 0) {
            this.showEmptyState();
        } else {
            data.forEach(file => this.addFileCard(file));
            this.updateFileCount(data.length);
        }

        sbClient
            .channel('files-channel')
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'files' },
                (payload) => {
                    const file = payload.new;
                    if (!document.querySelector(`.file-card[data-path="${file.storage_path}"]`)) {
                        const emptyState = document.querySelector('.empty-state');
                        if (emptyState) emptyState.remove();
                        this.addFileCard(file);
                        this.updateFileCount(document.querySelectorAll('.file-card').length);
                    }
                }
            )
            .on(
                'postgres_changes',
                { event: 'DELETE', schema: 'public', table: 'files' },
                (payload) => {
                    this.removeFileCard(payload.old.storage_path);
                    this.showNotification('File deleted');
                }
            )
            .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                    this.updateConnectionStatus(true);
                } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
                    this.updateConnectionStatus(false);
                }
            });
    }

    // ============================================
    // SUPABASE STORAGE - File Upload
    // ============================================
    async handleFileUpload(files) {
        if (!files || files.length === 0) return;

        const progressContainer = document.getElementById('progressContainer');
        const progressBar = document.getElementById('progressBar');
        const progressText = document.getElementById('progressText');

        for (let file of files) {
            progressContainer.style.display = 'block';
            progressBar.style.width = '0%';
            progressText.textContent = '0%';

            try {
                const storagePath = `uploads/${Date.now()}-${Math.round(Math.random() * 1e9)}_${file.name}`;

                const { error: uploadError } = await sbClient.storage
                    .from('uploads')
                    .upload(storagePath, file, {
                        cacheControl: '3600',
                        upsert: false,
                        contentType: file.type
                    });

                if (uploadError) throw uploadError;

                progressBar.style.width = '80%';
                progressText.textContent = '80%';

                const { data: urlData } = sbClient.storage
                    .from('uploads')
                    .getPublicUrl(storagePath);

                const { error: dbError } = await sbClient.from('files').insert({
                    original_name: file.name,
                    storage_path: storagePath,
                    download_url: urlData.publicUrl,
                    size: file.size,
                    mime_type: file.type || 'application/octet-stream'
                });

                if (dbError) throw dbError;

                progressBar.style.width = '100%';
                progressText.textContent = '100%';
                this.showNotification('File uploaded!');

                setTimeout(() => {
                    progressContainer.style.display = 'none';
                }, 1000);

            } catch (error) {
                console.error('Upload error:', error);
                this.showNotification('Upload failed: ' + error.message, 'error');
                progressContainer.style.display = 'none';
            }
        }
    }

    addFileCard(file) {
        const filesGrid = document.getElementById('filesGrid');
        const emptyState = filesGrid.querySelector('.empty-state');
        if (emptyState) emptyState.remove();

        const fileCard = document.createElement('div');
        fileCard.className = 'file-card';
        fileCard.dataset.path = file.storage_path;

        const fileIcon = this.getFileIcon(file.original_name, file.mime_type);
        const displayName = file.original_name || file.storage_path;
        const sizeFormatted = this.formatSize(file.size);
        const fileDate = file.created_at ? new Date(file.created_at).toLocaleTimeString() : '';

        fileCard.innerHTML = `
            <div class="file-icon">
                <i class="${fileIcon}"></i>
            </div>
            <div class="file-name" title="${displayName}">${displayName}</div>
            <div class="file-meta">
                <span class="file-size">${sizeFormatted}</span>
                <span class="file-date">${fileDate}</span>
            </div>
            <div class="file-actions">
                <a class="action-btn download-btn" href="${file.download_url}" download="${displayName}" target="_blank">
                    <i class="fas fa-download"></i> Download
                </a>
                <button class="action-btn delete-btn" onclick="app.deleteFile('${file.storage_path}', '${file.id}')">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </div>
        `;

        filesGrid.insertBefore(fileCard, filesGrid.firstChild);
        this.updateFileCount(document.querySelectorAll('.file-card').length);
    }

    removeFileCard(storagePath) {
        const fileCard = document.querySelector(`.file-card[data-path="${storagePath}"]`);
        if (fileCard) {
            fileCard.style.opacity = '0';
            fileCard.style.transform = 'scale(0.8)';
            setTimeout(() => {
                fileCard.remove();
                this.updateFileCount(document.querySelectorAll('.file-card').length);
                if (document.querySelectorAll('.file-card').length === 0) {
                    this.showEmptyState();
                }
            }, 300);
        }
    }

    // ============================================
    // SUPABASE DELETE - Storage + DB
    // ============================================
    async deleteFile(storagePath, fileId) {
        if (!confirm('Are you sure you want to delete this file?')) return;

        try {
            const { error: storageError } = await sbClient.storage
                .from('uploads')
                .remove([storagePath]);

            if (storageError) throw storageError;

            const { error: dbError } = await sbClient
                .from('files')
                .delete()
                .eq('id', fileId);

            if (dbError) throw dbError;

        } catch (error) {
            console.error('Delete error:', error);
            this.showNotification('Delete failed: ' + error.message, 'error');
        }
    }

    showEmptyState() {
        const filesGrid = document.getElementById('filesGrid');
        if (filesGrid.children.length === 0) {
            filesGrid.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-inbox"></i>
                    <p>No files shared yet</p>
                    <small>Upload a file to get started</small>
                </div>
            `;
        }
    }

    formatSize(bytes) {
        if (!bytes) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
    }

    getFileIcon(filename, mimeType) {
        if (mimeType) {
            if (mimeType.startsWith('image/'))        return 'fas fa-file-image';
            if (mimeType.startsWith('video/'))        return 'fas fa-file-video';
            if (mimeType.startsWith('audio/'))        return 'fas fa-file-audio';
            if (mimeType === 'application/pdf')       return 'fas fa-file-pdf';
            if (mimeType.includes('word'))            return 'fas fa-file-word';
            if (mimeType.includes('zip') || mimeType.includes('rar')) return 'fas fa-file-archive';
            if (mimeType.startsWith('text/'))         return 'fas fa-file-alt';
        }
        if (filename) {
            const ext = filename.split('.').pop().toLowerCase();
            const icons = {
                pdf:  'fas fa-file-pdf',
                doc:  'fas fa-file-word',  docx: 'fas fa-file-word',
                txt:  'fas fa-file-alt',
                jpg:  'fas fa-file-image', jpeg: 'fas fa-file-image',
                png:  'fas fa-file-image', gif:  'fas fa-file-image', webp: 'fas fa-file-image',
                mp4:  'fas fa-file-video', mov:  'fas fa-file-video', avi:  'fas fa-file-video',
                mp3:  'fas fa-file-audio', wav:  'fas fa-file-audio',
                zip:  'fas fa-file-archive', rar: 'fas fa-file-archive', gz: 'fas fa-file-archive',
                js:   'fas fa-file-code',  html: 'fas fa-file-code',  css: 'fas fa-file-code',
                py:   'fas fa-file-code',  json: 'fas fa-file-code'
            };
            return icons[ext] || 'fas fa-file';
        }
        return 'fas fa-file';
    }

    updateFileCount(count) {
        document.getElementById('fileCount').textContent = count;
    }

    updateConnectionStatus(connected) {
        const icon = document.getElementById('statusIcon');
        const text = document.getElementById('statusText');
        if (connected) {
            icon.className = 'fas fa-circle connected';
            text.textContent = 'Connected';
        } else {
            icon.className = 'fas fa-circle disconnected';
            text.textContent = 'Disconnected';
        }
    }

    showQRCode() {
        const currentURL = window.location.href;
        const modal = document.getElementById('qrModal');
        const qrCanvas = document.getElementById('qrCanvas');
        const qrUrl = document.getElementById('qrUrl');
        qrUrl.textContent = currentURL;
        new QRious({
            element: qrCanvas,
            value: currentURL,
            size: 200,
            background: '#ffffff',
            foreground: '#000000'
        });
        modal.classList.add('active');
    }

    showNotification(message, type = 'success') {
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.innerHTML = `
            <i class="fas fa-${type === 'success' ? 'check-circle' : 'exclamation-circle'}"></i>
            <span>${message}</span>
        `;
        document.body.appendChild(notification);
        setTimeout(() => notification.classList.add('show'), 10);
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => document.body.removeChild(notification), 300);
        }, 3000);
    }
}

function closeQRModal() {
    document.getElementById('qrModal').classList.remove('active');
}
function copyQRURL() {
    const url = document.getElementById('qrUrl').textContent;
    navigator.clipboard.writeText(url).then(() => {
        window.app.showNotification('URL copied to clipboard!');
    });
}

document.addEventListener('DOMContentLoaded', () => {
    window.app = new AirShareApp();
});

const notificationStyles = document.createElement('style');
notificationStyles.textContent = `
    .notification {
        position: fixed; top: 20px; right: 20px;
        background: var(--surface-color);
        border-left: 4px solid var(--success-color);
        padding: 15px 20px; border-radius: var(--border-radius);
        box-shadow: var(--shadow); display: flex; align-items: center;
        gap: 10px; transform: translateX(120%); transition: transform 0.3s ease;
        z-index: 1001; max-width: 300px;
    }
    .notification.show { transform: translateX(0); }
    .notification.error { border-left-color: var(--danger-color); }
    .notification i { font-size: 1.2rem; }
    .notification.success i { color: var(--success-color); }
    .notification.error i { color: var(--danger-color); }
    .file-card { transition: opacity 0.3s ease, transform 0.3s ease; }
`;
document.head.appendChild(notificationStyles);