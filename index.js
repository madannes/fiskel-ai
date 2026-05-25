const STORAGE_KEY_PREFIX = 'mfa_';
const METADATA_KEY = 'mfa_metadata';

class MutualFundAnalyzer {
    constructor() {
        this.currentData = [];
        this.currentClosingDate = null;
        this.sortColumn = null;
        this.sortDirection = 'asc';
        this.init();
    }

    init() {
        this.attachEventListeners();
        this.loadHistory();
    }

    attachEventListeners() {
        document.getElementById('analyzeBtn').addEventListener('click', () => this.analyzeFunds());
        document.getElementById('clearBtn').addEventListener('click', () => this.clearInput());
        document.getElementById('exportCsvBtn').addEventListener('click', () => this.exportCSV());
        document.getElementById('exportJsonBtn').addEventListener('click', () => this.exportJSON());
        document.getElementById('copyTableBtn').addEventListener('click', () => this.copyToClipboard());

        document.querySelectorAll('th.sortable').forEach(th => {
            th.addEventListener('click', (e) => this.handleSort(e.target));
        });
    }

    clearInput() {
        document.getElementById('symbolsInput').value = '';
        this.clearMessages();
    }

    async analyzeFunds() {
        const input = document.getElementById('symbolsInput').value.trim();
        if (!input) {
            this.showMessage('Please enter at least one symbol', 'warning');
            return;
        }

        const symbols = this.parseInput(input);
        if (symbols.length === 0) {
            this.showMessage('No valid symbols found', 'error');
            return;
        }

        document.getElementById('analyzeBtn').disabled = true;
        this.showMessage(`Fetching data for ${symbols.length} fund(s)...`, 'info');
        this.showProgress(symbols);

        this.currentData = [];

        for (let i = 0; i < symbols.length; i++) {
            try {
                const data = await this.fetchFundData(symbols[i].symbol);
                const fundData = this.extractFundData(symbols[i].symbol, data);
                this.currentData.push(fundData);
                this.updateProgress(symbols[i].symbol, 'done', null);
            } catch (error) {
                this.currentData.push({
                    symbol: symbols[i].symbol,
                    name: 'ERROR',
                    description: error.message,
                    expenseRatio: 'N/A',
                    '1mo': 'N/A',
                    '3mo': 'N/A',
                    '6mo': 'N/A',
                    '1yr': 'N/A',
                    '3yr': 'N/A',
                    '5yr': 'N/A',
                    sharpeRatio: 'N/A',
                    error: true
                });
                this.updateProgress(symbols[i].symbol, 'error', error.message);
            }
            // Rate limiting
            await new Promise(r => setTimeout(r, 300));
        }

        document.getElementById('analyzeBtn').disabled = false;
        this.hideProgress();
        this.currentClosingDate = new Date().toLocaleString();
        this.renderResults();
        this.saveToStorage();
        this.loadHistory();
        this.showMessage(`Successfully loaded ${this.currentData.filter(d => !d.error).length} of ${symbols.length} funds`, 'success');
    }

    parseInput(input) {
        return input.split('\n')
            .map(line => {
                const parts = line.trim().split(/\s+/);
                if (parts.length > 0 && parts[0]) {
                    return { symbol: parts[0].toUpperCase(), position: parts[1] || null };
                }
                return null;
            })
            .filter(Boolean);
    }

    async fetchFundData(symbol) {
        const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${symbol}?modules=summaryDetail,fundProfile,fundPerformance,quoteType`;

        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('GET', url);
            xhr.setRequestHeader('User-Agent', 'Mozilla/5.0');
            xhr.timeout = 10000;

            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) {
                    try {
                        resolve(JSON.parse(xhr.responseText));
                    } catch (e) {
                        reject(new Error('Invalid JSON response'));
                    }
                } else {
                    reject(new Error(`HTTP ${xhr.status}`));
                }
            };

            xhr.onerror = () => reject(new Error('Network error'));
            xhr.ontimeout = () => reject(new Error('Request timeout'));

            xhr.send();
        });
    }

    extractFundData(symbol, yahooData) {
        const result = {
            symbol,
            name: '',
            description: '',
            expenseRatio: 'N/A',
            '1mo': 'N/A',
            '3mo': 'N/A',
            '6mo': 'N/A',
            '1yr': 'N/A',
            '3yr': 'N/A',
            '5yr': 'N/A',
            sharpeRatio: 'N/A'
        };

        try {
            const quote = yahooData.quoteSummary?.result?.[0];
            if (!quote) return result;

            result.name = quote.quoteType?.longName || quote.fundProfile?.fundName || symbol;
            result.description = quote.fundProfile?.categoryName || quote.fundProfile?.fundFamily || 'N/A';

            if (quote.fundProfile?.expenseRatio) {
                result.expenseRatio = (quote.fundProfile.expenseRatio.raw * 100).toFixed(2) + '%';
            }

            const perf = quote.fundPerformance?.annualTotalReturns || {};
            if (perf.oneMonth?.raw !== undefined) result['1mo'] = (perf.oneMonth.raw * 100).toFixed(2) + '%';
            if (perf.threeMonth?.raw !== undefined) result['3mo'] = (perf.threeMonth.raw * 100).toFixed(2) + '%';
            if (perf.sixMonth?.raw !== undefined) result['6mo'] = (perf.sixMonth.raw * 100).toFixed(2) + '%';
            if (perf.oneYear?.raw !== undefined) result['1yr'] = (perf.oneYear.raw * 100).toFixed(2) + '%';
            if (perf.threeYear?.raw !== undefined) result['3yr'] = (perf.threeYear.raw * 100).toFixed(2) + '%';
            if (perf.fiveYear?.raw !== undefined) result['5yr'] = (perf.fiveYear.raw * 100).toFixed(2) + '%';

            if (quote.fundPerformance?.sharpeRatio?.raw !== undefined) {
                result.sharpeRatio = quote.fundPerformance.sharpeRatio.raw.toFixed(2);
            }
        } catch (e) {
            console.error(`Error extracting data for ${symbol}:`, e);
        }

        return result;
    }

    renderResults() {
        const tbody = document.getElementById('tableBody');
        tbody.innerHTML = '';

        let sortedData = [...this.currentData];
        if (this.sortColumn) {
            sortedData.sort((a, b) => {
                let aVal = a[this.sortColumn];
                let bVal = b[this.sortColumn];

                // Handle numeric values (returns and ratios)
                if (this.sortColumn !== 'symbol' && this.sortColumn !== 'name' && this.sortColumn !== 'description') {
                    aVal = parseFloat(aVal) || 0;
                    bVal = parseFloat(bVal) || 0;
                }

                if (aVal < bVal) return this.sortDirection === 'asc' ? -1 : 1;
                if (aVal > bVal) return this.sortDirection === 'asc' ? 1 : -1;
                return 0;
            });
        }

        sortedData.forEach(fund => {
            const row = document.createElement('tr');
            if (fund.error) row.classList.add('error-row');

            row.innerHTML = `
                        <td><span class="symbol">${fund.symbol}</span></td>
                        <td>${fund.name}</td>
                        <td>${fund.description}</td>
                        <td><span class="expense-ratio">${fund.expenseRatio}</span></td>
                        <td class="${this.getReturnClass(fund['1mo'])}">${fund['1mo']}</td>
                        <td class="${this.getReturnClass(fund['3mo'])}">${fund['3mo']}</td>
                        <td class="${this.getReturnClass(fund['6mo'])}">${fund['6mo']}</td>
                        <td class="${this.getReturnClass(fund['1yr'])}">${fund['1yr']}</td>
                        <td class="${this.getReturnClass(fund['3yr'])}">${fund['3yr']}</td>
                        <td class="${this.getReturnClass(fund['5yr'])}">${fund['5yr']}</td>
                        <td>${fund.sharpeRatio}</td>
                    `;
            tbody.appendChild(row);
        });

        document.getElementById('resultsSection').classList.add('show');
    }

    getReturnClass(returnValue) {
        if (returnValue === 'N/A') return 'neutral';
        const val = parseFloat(returnValue);
        if (isNaN(val)) return 'neutral';
        return val > 0 ? 'positive' : val < 0 ? 'negative' : 'neutral';
    }

    handleSort(thElement) {
        const column = thElement.dataset.column;

        document.querySelectorAll('th.sortable').forEach(th => {
            th.classList.remove('sort-asc', 'sort-desc');
        });

        if (this.sortColumn === column) {
            this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
        } else {
            this.sortColumn = column;
            this.sortDirection = 'asc';
        }

        thElement.classList.add(this.sortDirection === 'asc' ? 'sort-asc' : 'sort-desc');
        this.renderResults();
    }

    saveToStorage() {
        const key = STORAGE_KEY_PREFIX + this.currentClosingDate;
        const data = {
            closingDate: this.currentClosingDate,
            funds: this.currentData,
            timestamp: Date.now()
        };
        localStorage.setItem(key, JSON.stringify(data));

        // Update metadata
        let metadata = this.getMetadata();
        metadata[key] = {
            closingDate: this.currentClosingDate,
            count: this.currentData.length,
            timestamp: Date.now()
        };
        localStorage.setItem(METADATA_KEY, JSON.stringify(metadata));
    }

    getMetadata() {
        const meta = localStorage.getItem(METADATA_KEY);
        return meta ? JSON.parse(meta) : {};
    }

    loadHistory() {
        const historyList = document.getElementById('historyList');
        const metadata = this.getMetadata();
        const entries = Object.entries(metadata).sort((a, b) => b[1].timestamp - a[1].timestamp);

        if (entries.length === 0) {
            historyList.innerHTML = '<div class="empty-state">No previous analyses</div>';
            return;
        }

        historyList.innerHTML = entries.map(([key, meta]) => `
                    <div class="history-item">
                        <div class="history-item-info">
                            <div class="history-date">${meta.closingDate}</div>
                            <div class="history-count">${meta.count} fund(s)</div>
                        </div>
                        <div class="history-actions">
                            <button class="btn-load" onclick="analyzer.loadFromStorage('${key}')">Load</button>
                            <button class="btn-delete" onclick="analyzer.deleteFromStorage('${key}')">Delete</button>
                        </div>
                    </div>
                `).join('');
    }

    loadFromStorage(key) {
        const data = localStorage.getItem(key);
        if (data) {
            const parsed = JSON.parse(data);
            this.currentData = parsed.funds;
            this.currentClosingDate = parsed.closingDate;
            this.sortColumn = null;
            this.sortDirection = 'asc';
            this.renderResults();
            this.showMessage(`Loaded ${parsed.funds.length} funds from ${parsed.closingDate}`, 'success');
        }
    }

    deleteFromStorage(key) {
        if (confirm('Delete this analysis?')) {
            localStorage.removeItem(key);
            let metadata = this.getMetadata();
            delete metadata[key];
            localStorage.setItem(METADATA_KEY, JSON.stringify(metadata));
            this.loadHistory();
            this.showMessage('Analysis deleted', 'success');
        }
    }

    exportCSV() {
        if (this.currentData.length === 0) return;

        const headers = ['Symbol', 'Name', 'Description', 'Expense Ratio', '1 Mo', '3 Mo', '6 Mo', '1 Yr', '3 Yr', '5 Yr', 'Sharpe Ratio'];
        const rows = this.currentData.map(fund => [
            fund.symbol,
            fund.name,
            fund.description,
            fund.expenseRatio,
            fund['1mo'],
            fund['3mo'],
            fund['6mo'],
            fund['1yr'],
            fund['3yr'],
            fund['5yr'],
            fund.sharpeRatio
        ]);

        const csv = [headers, ...rows]
            .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
            .join('\n');

        this.download(csv, `mutual-funds-${Date.now()}.csv`, 'text/csv');
        this.showMessage('CSV exported', 'success');
    }

    exportJSON() {
        if (this.currentData.length === 0) return;

        const json = JSON.stringify({
            closingDate: this.currentClosingDate,
            funds: this.currentData
        }, null, 2);

        this.download(json, `mutual-funds-${Date.now()}.json`, 'application/json');
        this.showMessage('JSON exported', 'success');
    }

    copyToClipboard() {
        if (this.currentData.length === 0) return;

        const headers = ['Symbol', 'Name', 'Description', 'Expense Ratio', '1 Mo', '3 Mo', '6 Mo', '1 Yr', '3 Yr', '5 Yr', 'Sharpe Ratio'];
        const rows = this.currentData.map(fund => [
            fund.symbol,
            fund.name,
            fund.description,
            fund.expenseRatio,
            fund['1mo'],
            fund['3mo'],
            fund['6mo'],
            fund['1yr'],
            fund['3yr'],
            fund['5yr'],
            fund.sharpeRatio
        ]);

        const text = [headers, ...rows]
            .map(row => row.join('\t'))
            .join('\n');

        navigator.clipboard.writeText(text).then(() => {
            this.showMessage('Table copied to clipboard', 'success');
        }).catch(() => {
            this.showMessage('Failed to copy', 'error');
        });
    }

    download(content, filename, type) {
        const blob = new Blob([content], { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    showProgress(symbols) {
        const progressDiv = document.getElementById('fetchProgress');
        progressDiv.innerHTML = symbols.map((s, i) => `
                    <div class="progress-item" data-symbol="${s.symbol}">
                        <span class="progress-badge">${i + 1}</span>
                        <span>${s.symbol}</span>
                    </div>
                `).join('');
        progressDiv.classList.add('show');
    }

    updateProgress(symbol, status, error) {
        const item = document.querySelector(`[data-symbol="${symbol}"]`);
        if (item) {
            item.classList.add(status);
            if (error) {
                item.innerHTML += ` <small>${error}</small>`;
            }
        }
    }

    hideProgress() {
        document.getElementById('fetchProgress').classList.remove('show');
    }

    showMessage(message, type) {
        const msg = document.getElementById('statusMessage');
        msg.textContent = message;
        msg.className = `status-message show ${type}`;
        setTimeout(() => msg.classList.remove('show'), 4000);
    }

    clearMessages() {
        document.getElementById('statusMessage').classList.remove('show');
    }
}

// Initialize
const analyzer = new MutualFundAnalyzer();