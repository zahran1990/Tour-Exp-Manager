"use client";
import React, { useState, useEffect } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  Wallet, 
  Calendar, 
  Plus, 
  Trash2, 
  Plane, 
  Camera, 
  Utensils, 
  Hotel,
  TrendingUp,
  MapPin,
  ArrowRightLeft,
  Settings,
  Info,
  Download,
  FileText,
  FileSpreadsheet,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Pencil,
  Printer,
  Tag,
  X,
  Bus,
  Filter,
  Database,
  Upload,
  PieChart,
  BarChart3
} from 'lucide-react';

const CURRENCY_SYMBOLS = {
  USD: '$', EUR: '€', GBP: '£', JPY: '¥', AUD: 'A$', CAD: 'C$', 
  CHF: 'CHF', CNY: '¥', HKD: 'HK$', NZD: 'NZ$', SGD: 'S$', MYR: 'RM', 
  LKR: 'Rs.', INR: '₹', IDR: 'Rp', THB: '฿', VND: '₫', KRW: '₩', 
  PHP: '₱', ZAR: 'R', RUB: '₽', BRL: 'R$', MXN: '$', AED: 'د.إ', 
  SAR: '﷼'
};

const App = () => {
  const [activeTab, setActiveTab] = useState('expenses');
  const [expenses, setExpenses] = useState([]);
  const [itinerary, setItinerary] = useState([]);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showItineraryModal, setShowItineraryModal] = useState(false);
  
  // Custom Category State & Filtering
  const [expenseCategories, setExpenseCategories] = useState([
    'Food', 'Transport', 'Sight', 'Lodging', 'Singapore', 'Malaysia', 'Others'
  ]);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [filterCategory, setFilterCategory] = useState('All');
  const [exportSelectedCategories, setExportSelectedCategories] = useState(['All']);

  // Edit state trackers
  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [editingItinId, setEditingItinId] = useState(null);
  
  // State to manage the print/pdf view
  const [printMode, setPrintMode] = useState(null);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);

  // Home currency and spending currencies
  const [homeCurrency, setHomeCurrency] = useState({ code: 'LKR', symbol: 'Rs.' });
  const [spendingCurrencies, setSpendingCurrencies] = useState([
    { code: 'SGD', symbol: 'S$', rate: 251.15 },
    { code: 'MYR', symbol: 'RM', rate: 80.52 }
  ]);
  const [tripDuration, setTripDuration] = useState(7);

  // Derived rates object from spending currencies
  const rates = Object.fromEntries([
    ...spendingCurrencies.map(c => [c.code, c.rate]),
    [homeCurrency.code, 1]
  ]);

  // --- ANALYTICS CALCULATIONS ---
  const getAnalytics = () => {
    const totalSpent = expenses.reduce((sum, exp) => sum + (exp.amount * (rates[exp.currency] || 1)), 0);
    
    // Category Breakdown
    const allUsedCategories = [...new Set([...expenseCategories, ...expenses.map(e => e.category)])];
    const categoryBreakdown = allUsedCategories.map(cat => {
      const catExpenses = expenses.filter(e => e.category === cat);
      const total = catExpenses.reduce((sum, e) => sum + (e.amount * (rates[e.currency] || 1)), 0);
      return {
        name: cat,
        total: total,
        percentage: totalSpent > 0 ? (total / totalSpent) * 100 : 0,
        count: catExpenses.length
      };
    }).sort((a, b) => b.total - a.total);

    // Daily Breakdown
    const dailyMap = {};
    expenses.forEach(e => {
      const normalizedDate = (e.date || new Date().toISOString()).split('T')[0];
      dailyMap[normalizedDate] = (dailyMap[normalizedDate] || 0) + (e.amount * (rates[e.currency] || 1));
    });
    
    let dailyData = [];
    if (expenses.length > 0) {
      const dates = expenses.map(e => (e.date || new Date().toISOString()).split('T')[0]).sort();
      let curr = new Date(dates[0]);
      const end = new Date(dates[dates.length - 1]);
      
      while (curr <= end) {
        const dateStr = curr.toISOString().split('T')[0];
        dailyData.push({
          date: dateStr,
          total: dailyMap[dateStr] || 0
        });
        curr.setUTCDate(curr.getUTCDate() + 1);
      }
    }

    const maxDaily = dailyData.length > 0 ? Math.max(...dailyData.map(d => d.total || 0)) : 0;
    
    const avgPerDay = (dailyData.length > 0 && totalSpent > 0) ? (totalSpent / dailyData.length) : 0;
    const topCategory = categoryBreakdown.length > 0 && categoryBreakdown[0].total > 0 ? categoryBreakdown[0] : null;

    return { 
      totalSpent: isNaN(totalSpent) ? 0 : totalSpent, 
      categoryBreakdown, 
      dailyData, 
      maxDaily: isNaN(maxDaily) ? 0 : maxDaily, 
      avgPerDay: isNaN(avgPerDay) ? 0 : avgPerDay, 
      topCategory 
    };
  };

  const analytics = getAnalytics();

  // Helper to get symbol for a currency code
  const getCurrencySymbol = (code) => {
    if (code === homeCurrency.code) return homeCurrency.symbol;
    const found = spendingCurrencies.find(c => c.code === code);
    return found ? found.symbol : code;
  };

  // Safe home currency updater — renames existing expenses when code changes
  const updateHomeCurrency = (updates) => {
    const newHome = { ...homeCurrency, ...updates };
    // If the code changed, rename all expenses that used the old code
    if (updates.code && updates.code !== homeCurrency.code) {
      const oldCode = homeCurrency.code;
      const newCode = updates.code;
      setExpenses(prev => prev.map(e => 
        e.currency === oldCode ? { ...e, currency: newCode } : e
      ));
      
      // Remove the new code from spending currencies if it exists there
      setSpendingCurrencies(prev => prev.filter(c => c.code !== newCode));
    }
    setHomeCurrency(newHome);
  };

  // All available currency codes for selection
  const allCurrencyCodes = Array.from(new Set([homeCurrency.code, ...spendingCurrencies.map(c => c.code)]));

  // State for new/editing items
  // New currency form state
  const [newCurrencyCode, setNewCurrencyCode] = useState('');
  const [newCurrencySymbol, setNewCurrencySymbol] = useState('');
  const [newCurrencyRate, setNewCurrencyRate] = useState('');

  const [newExp, setNewExp] = useState({ description: '', amount: '', currency: 'SGD', category: 'Food', date: new Date().toISOString().split('T')[0] });
  const [newItin, setNewItin] = useState({ day: 'Day 1', time: '09:00', activity: '', location: '', type: 'Sight' });

  // --- PERSISTENCE LOGIC ---
  const STORAGE_KEYS = {
    EXPENSES: 'sg_my_expenses',
    ITINERARY: 'sg_my_itinerary',
    CATEGORIES: 'sg_my_categories',
    RATES: 'sg_my_rates',
    HOME_CURRENCY: 'sg_my_home_currency',
    SPENDING_CURRENCIES: 'sg_my_spending_currencies',
    TRIP_DURATION: 'sg_my_trip_duration'
  };

  // Load data from localStorage on mount
  useEffect(() => {
    const savedExpenses = localStorage.getItem(STORAGE_KEYS.EXPENSES);
    const savedItinerary = localStorage.getItem(STORAGE_KEYS.ITINERARY);
    const savedCategories = localStorage.getItem(STORAGE_KEYS.CATEGORIES);
    const savedRates = localStorage.getItem(STORAGE_KEYS.RATES);

    if (savedExpenses) {
      setExpenses(JSON.parse(savedExpenses));
    }

    if (savedItinerary) {
      setItinerary(JSON.parse(savedItinerary));
    }

    if (savedCategories) {
      setExpenseCategories(JSON.parse(savedCategories));
    }

    // Legacy rates migration: if old rates exist but no spending currencies, migrate
    const savedHomeCurrency = localStorage.getItem(STORAGE_KEYS.HOME_CURRENCY);
    const savedSpendingCurrencies = localStorage.getItem(STORAGE_KEYS.SPENDING_CURRENCIES);

    if (savedHomeCurrency) {
      setHomeCurrency(JSON.parse(savedHomeCurrency));
    }
    if (savedSpendingCurrencies) {
      setSpendingCurrencies(JSON.parse(savedSpendingCurrencies));
    }

    const savedTripDuration = localStorage.getItem(STORAGE_KEYS.TRIP_DURATION);
    if (savedTripDuration) {
      const parsed = parseInt(savedTripDuration, 10);
      setTripDuration(isNaN(parsed) ? 7 : parsed);
    }

    return () => {};
  }, []);

  // Save changes to localStorage
  useEffect(() => {
    if (expenses.length > 0) {
      localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(expenses));
    }
  }, [expenses]);

  useEffect(() => {
    if (itinerary.length > 0) {
      localStorage.setItem(STORAGE_KEYS.ITINERARY, JSON.stringify(itinerary));
    }
  }, [itinerary]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(expenseCategories));
  }, [expenseCategories]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.HOME_CURRENCY, JSON.stringify(homeCurrency));
  }, [homeCurrency]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.SPENDING_CURRENCIES, JSON.stringify(spendingCurrencies));
  }, [spendingCurrencies]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.TRIP_DURATION, tripDuration.toString());
  }, [tripDuration]);


  // --- CUSTOM CATEGORY LOGIC ---
  const addCategory = () => {
    const trimmedName = newCategoryName.trim();
    if (trimmedName && !expenseCategories.includes(trimmedName)) {
      setExpenseCategories([...expenseCategories, trimmedName]);
      setNewCategoryName('');
    }
  };

  const deleteCategory = (catToDelete) => {
    setExpenseCategories(expenseCategories.filter(cat => cat !== catToDelete));
    if (filterCategory === catToDelete) setFilterCategory('All');
  };

  const getCategoryIcon = (categoryName) => {
    const iconMap = {
      'Food': <Utensils size={18} />,
      'Flight': <Plane size={18} />,
      'Transport': <Bus size={18} />,
      'Sight': <Camera size={18} />,
      'Lodging': <Hotel size={18} />,
      'Others': <TrendingUp size={18} />
    };
    return iconMap[categoryName] || <Tag size={18} />;
  };

  // Dynamically compile a list of all filter options
  const uniqueCategoriesInUse = [...new Set(expenses.map(e => e.category))];
  const allFilterOptions = ['All', ...new Set([...expenseCategories, ...uniqueCategoriesInUse])];

  // Derived state for filtered expenses
  const filteredExpenses = filterCategory === 'All' 
    ? expenses 
    : expenses.filter(e => e.category === filterCategory);

  const expensesToExport = exportSelectedCategories.includes('All') 
    ? expenses 
    : expenses.filter(e => exportSelectedCategories.includes(e.category));

  const exportTotalHome = expensesToExport.reduce((sum, exp) => sum + (exp.amount * (rates[exp.currency] || 1)), 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const calculateSubtotalHome = () => {
    return filteredExpenses.reduce((sum, exp) => sum + (exp.amount * (rates[exp.currency] || 1)), 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // --- EXPENSE LOGIC ---
  const handleExpenseSave = () => {
    if (!newExp.description || !newExp.amount || !newExp.date) return;
    if (editingExpenseId) {
      setExpenses(expenses.map(e => e.id === editingExpenseId ? { ...e, ...newExp, amount: parseFloat(newExp.amount) } : e));
    } else {
      const item = { ...newExp, id: Date.now(), amount: parseFloat(newExp.amount) };
      setExpenses([item, ...expenses]);
    }
    closeExpenseModal();
  };

  const startEditExpense = (exp) => {
    setNewExp({ description: exp.description, amount: exp.amount, currency: exp.currency, category: exp.category, date: exp.date || new Date().toISOString().split('T')[0] });
    setEditingExpenseId(exp.id);
    setShowExpenseModal(true);
  };

  const closeExpenseModal = () => {
    setNewExp({ description: '', amount: '', currency: spendingCurrencies[0]?.code || homeCurrency.code, category: filterCategory !== 'All' ? filterCategory : (expenseCategories[0] || 'Food'), date: new Date().toISOString().split('T')[0] });
    setEditingExpenseId(null);
    setShowExpenseModal(false);
  };

  const deleteExpense = (id) => setExpenses(expenses.filter(e => e.id !== id));

  // --- ITINERARY LOGIC ---
  const handleItinerarySave = () => {
    if (!newItin.activity) return;
    if (editingItinId) {
      setItinerary(itinerary.map(i => i.id === editingItinId ? { ...i, ...newItin } : i));
    } else {
      const item = { ...newItin, id: Date.now() };
      setItinerary([...itinerary, item]);
    }
    closeItineraryModal();
  };

  const startEditItinerary = (item) => {
    setNewItin({ day: item.day, time: item.time, activity: item.activity, location: item.location, type: item.type });
    setEditingItinId(item.id);
    setShowItineraryModal(true);
  };

  const closeItineraryModal = () => {
    setNewItin({ day: 'Day 1', time: '09:00', activity: '', location: '', type: 'Sight' });
    setEditingItinId(null);
    setShowItineraryModal(false);
  };

  const deleteItin = (id) => setItinerary(itinerary.filter(i => i.id !== id));

  // --- HELPERS ---
  const calculateTotalHome = () => {
    return expenses.reduce((sum, exp) => sum + (exp.amount * (rates[exp.currency] || 1)), 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const getCurrencyTotals = () => {
    const defaults = Object.fromEntries(allCurrencyCodes.map(c => [c, 0]));
    return expenses.reduce((acc, exp) => {
      acc[exp.currency] = (acc[exp.currency] || 0) + exp.amount;
      return acc;
    }, defaults);
  };

  // Currency management
  const addSpendingCurrency = () => {
    const code = newCurrencyCode.trim().toUpperCase();
    const symbol = newCurrencySymbol.trim() || code;
    const rate = parseFloat(newCurrencyRate) || 1;
    if (!code) return;
    if (code === homeCurrency.code || spendingCurrencies.some(c => c.code === code)) return;
    setSpendingCurrencies([...spendingCurrencies, { code, symbol, rate }]);
    setNewCurrencyCode('');
    setNewCurrencySymbol('');
    setNewCurrencyRate('');
  };

  const removeSpendingCurrency = (code) => {
    setSpendingCurrencies(spendingCurrencies.filter(c => c.code !== code));
  };

  const updateSpendingCurrencyRate = (code, newRate) => {
    setSpendingCurrencies(spendingCurrencies.map(c => 
      c.code === code ? { ...c, rate: parseFloat(newRate) || 0 } : c
    ));
  };

  const currencyTotals = getCurrencyTotals();

  // --- EXPORT LOGIC ---
  const exportToCSV = (type) => {
    console.log(`Starting CSV export for: ${type}`);
    let csvContent = "\uFEFF"; 
    try {
      if (type === 'expenses') {
        csvContent += `Date,Description,Category,Currency,Amount,Exchange Rate (${homeCurrency.code}),Total in ${homeCurrency.code}\n`;
        expensesToExport.forEach(e => {
          const total = (e.amount * (rates[e.currency] || 1)).toFixed(2);
          const desc = `"${e.description.replace(/"/g, '""')}"`; 
          csvContent += `${e.date},${desc},${e.category},${e.currency},${e.amount},${rates[e.currency] || 1},${total}\n`;
        });
      } else {
        csvContent += "Day,Time,Type,Activity,Location\n";
        const sortedItin = [...itinerary].sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
        sortedItin.forEach(i => {
          const act = `"${i.activity.replace(/"/g, '""')}"`;
          const loc = `"${i.location.replace(/"/g, '""')}"`;
          csvContent += `${i.day},${i.time},${i.type},${act},${loc}\n`;
        });
      }

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      
      link.setAttribute('href', url);
      link.setAttribute('download', `Trip_${type}_${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      
      document.body.appendChild(link);
      link.click();
      
      setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        console.log("CSV export triggered successfully");
      }, 100);
    } catch (error) {
      console.error("Error during CSV export:", error);
      alert("Failed to export CSV. Please check the console for details.");
    }
  };


  const downloadPDF = () => {
    try {
      setIsGeneratingPDF(true);
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();

      // Header
      doc.setFillColor(79, 70, 229); // indigo-600
      doc.rect(0, 0, pageWidth, 28, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('Tour Exp Manager', 14, 14);
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(printMode === 'expenses' ? 'Expense Report' : 'Travel Itinerary', 14, 22);
      doc.text(new Date().toLocaleDateString(), pageWidth - 14, 22, { align: 'right' });

      doc.setTextColor(0, 0, 0);

      if (printMode === 'expenses') {
        // Expenses table
        const tableData = expensesToExport.map(e => [
          e.date,
          e.description,
          e.category,
          `${e.currency} ${e.amount.toFixed(2)}`,
          `${homeCurrency.symbol} ${(e.amount * (rates[e.currency] || 1)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        ]);

        autoTable(doc, {
          startY: 35,
          head: [['Date', 'Description', 'Category', 'Amount', `${homeCurrency.code} Total`]],
          body: tableData,
          foot: [['', '', '', 'GRAND TOTAL:', `${homeCurrency.symbol} ${exportTotalHome}`]],
          headStyles: {
            fillColor: [241, 245, 249],   // slate-100
            textColor: [71, 85, 105],     // slate-600
            fontStyle: 'bold',
            fontSize: 9
          },
          bodyStyles: {
            fontSize: 9,
            textColor: [30, 41, 59]       // slate-800
          },
          footStyles: {
            fillColor: [238, 242, 255],   // indigo-50
            textColor: [30, 27, 75],      // indigo-900
            fontStyle: 'bold',
            fontSize: 11
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252]    // slate-50
          },
          columnStyles: {
            4: { halign: 'right' }
          },
          margin: { left: 14, right: 14 },
          theme: 'grid',
          styles: { lineColor: [226, 232, 240], lineWidth: 0.2 } // slate-200
        });

        // Exchange rate footnote
        const finalY = doc.lastAutoTable.finalY + 8;
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184); // slate-400
        const rateText = spendingCurrencies.map(c => `1 ${c.code} = ${c.rate} ${homeCurrency.code}`).join(' | ');
        doc.text(`* Exchange rates used: ${rateText}`, 14, finalY);

      } else {
        // Itinerary table
        const sortedItin = [...itinerary].sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
        const tableData = sortedItin.map(i => [
          `${i.day}\n${i.time}`,
          i.type,
          i.activity,
          i.location
        ]);

        autoTable(doc, {
          startY: 35,
          head: [['Day & Time', 'Type', 'Activity', 'Location']],
          body: tableData,
          headStyles: {
            fillColor: [241, 245, 249],
            textColor: [71, 85, 105],
            fontStyle: 'bold',
            fontSize: 9
          },
          bodyStyles: {
            fontSize: 9,
            textColor: [30, 41, 59]
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252]
          },
          margin: { left: 14, right: 14 },
          theme: 'grid',
          styles: { lineColor: [226, 232, 240], lineWidth: 0.2 }
        });
      }

      doc.save(`Trip_${printMode}_${new Date().toISOString().split('T')[0]}.pdf`);
      console.log('PDF generated successfully');
      setIsGeneratingPDF(false);
    } catch (err) {
      console.error('PDF Generation Error:', err);
      alert('Failed to generate PDF: ' + err.message);
    }
  };

  // --- BACKUP & RESTORE LOGIC ---
  const backupData = () => {
    try {
      const data = {
        version: "1.0",
        timestamp: new Date().toISOString(),
        expenses,
        itinerary,
        expenseCategories,
        homeCurrency,
        spendingCurrencies,
        tripDuration
      };
      
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Trip_Backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Backup failed:", error);
      alert("Failed to create backup.");
    }
  };

  const restoreData = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!window.confirm("This will overwrite all current expenses, itinerary items, and settings. Are you sure you want to proceed?")) {
      event.target.value = ''; // Reset input
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = JSON.parse(e.target.result);
        
        // Basic validation
        if (!json.expenses || !json.itinerary) {
          throw new Error("Invalid backup file format.");
        }

        // Update state
        if (json.expenses) setExpenses(json.expenses);
        if (json.itinerary) setItinerary(json.itinerary);
        if (json.expenseCategories) setExpenseCategories(json.expenseCategories);
        if (json.homeCurrency) setHomeCurrency(json.homeCurrency);
        if (json.spendingCurrencies) setSpendingCurrencies(json.spendingCurrencies);
        if (json.tripDuration) setTripDuration(parseInt(json.tripDuration, 10));

        alert("Data restored successfully!");
      } catch (error) {
        console.error("Restore failed:", error);
        alert("Failed to restore data. Please ensure the file is a valid backup JSON.");
      }
      event.target.value = ''; // Reset input
    };
    reader.readAsText(file);
  };




  // -------------------------------------------------------------------------
  // PRINTABLE/PDF VIEW COMPONENT 
  // -------------------------------------------------------------------------
  if (printMode) {
    return (
      <div id="printable-view-container" className="min-h-screen bg-slate-200 font-sans sm:p-6 print:bg-white print:p-0">

        <style>
          {`
            @media print {
              body { background: white; margin: 0; padding: 0; }
              .no-print { display: none !important; }
              @page { margin: 15mm; }
            }
            
            /* Override Tailwind v4 lab() colors for html2canvas compatibility */
            #printable-view-container {
              --color-indigo-50: #eef2ff !important;
              --color-indigo-100: #e0e7ff !important;
              --color-indigo-200: #c7d2fe !important;
              --color-indigo-400: #818cf8 !important;
              --color-indigo-500: #6366f1 !important;
              --color-indigo-600: #4f46e5 !important;
              --color-indigo-700: #4338ca !important;
              --color-indigo-800: #3730a3 !important;
              --color-indigo-900: #1e1b4b !important;
              --color-slate-50: #f8fafc !important;
              --color-slate-100: #f1f5f9 !important;
              --color-slate-200: #e2e8f0 !important;
              --color-slate-300: #cbd5e1 !important;
              --color-slate-400: #94a3b8 !important;
              --color-slate-500: #64748b !important;
              --color-slate-600: #475569 !important;
              --color-slate-700: #334155 !important;
              --color-slate-800: #1e293b !important;
              --color-slate-900: #0f172a !important;
              --color-gray-500: #6b7280 !important;
              --color-green-50: #f0fdf4 !important;
              --color-green-700: #15803d !important;
              --color-red-50: #fef2f2 !important;
              --color-red-700: #b91c1c !important;
            }


            /* Specifically target the container background since it uses bg-slate-200 */
            #printable-view-container {
              background-color: var(--color-slate-200) !important;
            }
          `}
        </style>


        
        {/* Top Control Bar */}
        <div className="no-print bg-slate-800 text-white p-4 sticky top-0 z-50 flex flex-wrap gap-2 justify-between items-center shadow-lg sm:rounded-2xl sm:max-w-4xl sm:mx-auto sm:mb-6">
          <button onClick={() => setPrintMode(null)} className="flex items-center gap-2 bg-slate-700 hover:bg-slate-600 px-4 py-2 rounded-xl text-sm font-bold transition-colors">
            <ChevronLeft size={16} /> Back
          </button>
          
          <div className="flex gap-2">
            <button onClick={() => window.print()} className="flex items-center gap-2 bg-slate-700 hover:bg-slate-600 text-white px-4 py-2 rounded-xl text-sm font-bold transition-colors">
              <Printer size={16} /> Print
            </button>
            <button 
              onClick={downloadPDF} 
              disabled={isGeneratingPDF}
              className={`flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-bold transition-all shadow-md ${isGeneratingPDF ? 'bg-indigo-400 opacity-70' : 'bg-indigo-500 hover:bg-indigo-400 text-white'}`}
            >
              <Download size={18} className={isGeneratingPDF ? "animate-bounce" : ""} /> 
              {isGeneratingPDF ? 'Saving...' : 'Download PDF'}
            </button>
          </div>
        </div>

        {/* The Actual Area converted to PDF */}
        <div id="pdf-content-area" className="bg-white text-black p-6 sm:p-10 max-w-4xl mx-auto shadow-xl print:shadow-none print:m-0 sm:rounded-2xl">
          <div className="border-b-2 border-indigo-600 pb-4 mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-indigo-900 leading-tight">Tour Exp Manager</h1>
            <p className="text-gray-500 uppercase tracking-widest text-sm mt-1">
              {printMode === 'expenses' ? 'Expense Report' : 'Travel Itinerary'}
            </p>
          </div>

          {printMode === 'expenses' && (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[500px]">
                  <thead>
                    <tr className="bg-slate-100 text-sm uppercase tracking-wider text-slate-600">
                      <th className="p-3 border-b border-slate-300">Date</th>
                      <th className="p-3 border-b border-slate-300">Description</th>
                      <th className="p-3 border-b border-slate-300">Category</th>
                      <th className="p-3 border-b border-slate-300">Amount</th>
                      <th className="p-3 border-b border-slate-300 text-right">{homeCurrency.code} Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expensesToExport.map((e, idx) => (
                      <tr key={idx} className="border-b border-slate-100 text-sm">
                        <td className="p-3 whitespace-nowrap">{e.date}</td>
                        <td className="p-3 font-medium">{e.description}</td>
                        <td className="p-3 text-slate-500">{e.category}</td>
                        <td className="p-3 whitespace-nowrap">{e.currency} {e.amount.toFixed(2)}</td>
                        <td className="p-3 text-right whitespace-nowrap">{homeCurrency.symbol} {(e.amount * (rates[e.currency] || 1)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="font-bold text-lg bg-indigo-50 text-indigo-900">
                      <td colSpan="4" className="p-4 text-left border-t-2 border-indigo-200">GRAND TOTAL ({homeCurrency.code}):</td>
                      <td className="p-4 text-right border-t-2 border-indigo-200 whitespace-nowrap">{homeCurrency.symbol} {exportTotalHome}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div className="mt-8 text-xs text-slate-400">* Exchange rates used: {spendingCurrencies.map(c => `1 ${c.code} = ${c.rate} ${homeCurrency.code}`).join(' | ')}</div>
            </>
          )}

          {printMode === 'itinerary' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[500px]">
                <thead>
                  <tr className="bg-slate-100 text-sm uppercase tracking-wider text-slate-600">
                    <th className="p-3 border-b border-slate-300">Day & Time</th>
                    <th className="p-3 border-b border-slate-300">Type</th>
                    <th className="p-3 border-b border-slate-300">Activity</th>
                    <th className="p-3 border-b border-slate-300">Location</th>
                  </tr>
                </thead>
                <tbody>
                  {[...itinerary].sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time)).map((i, idx) => (
                    <tr key={idx} className="border-b border-slate-100 text-sm">
                      <td className="p-3 whitespace-nowrap"><span className="font-bold">{i.day}</span> <br/><span className="text-slate-500">{i.time}</span></td>
                      <td className="p-3 text-slate-500">{i.type}</td>
                      <td className="p-3 font-medium">{i.activity}</td>
                      <td className="p-3">{i.location}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }
  // -------------------------------------------------------------------------

  return (
    <div className="min-h-screen bg-slate-50 pb-24 font-sans text-slate-900 no-print">
      {/* Header */}
      <header className="bg-indigo-600 text-white p-6 rounded-b-3xl shadow-lg sticky top-0 z-10 transition-all">
        <div className="flex justify-between items-center mb-4 gap-2">
          <div className="flex-1">
            <h1 className="text-xl font-bold leading-tight">Tour Exp Manager</h1>
            <p className="text-indigo-200 text-sm mt-1">Trip Log & Planner</p>
          </div>
          <div className="shrink-0 flex items-center justify-center bg-white/10 p-1.5 rounded-2xl shadow-sm border border-white/20">
            <img src="/logo.png" alt="Tour Exp Manager Logo" className="w-12 h-12 rounded-xl object-cover" />
          </div>
        </div>
        <div className="bg-white/10 rounded-2xl p-4 backdrop-blur-md border border-white/10 mt-2 transition-all">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs uppercase tracking-wider text-indigo-200 mb-1">Total Trip Spending ({homeCurrency.code})</p>
              <p className="text-3xl font-mono font-bold tracking-tight">{homeCurrency.symbol} {calculateTotalHome()}</p>
            </div>
            <button 
              onClick={() => setShowBreakdown(!showBreakdown)}
              className="bg-white/20 hover:bg-white/30 px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-1 mt-1"
            >
              Breakdown {showBreakdown ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>

          {showBreakdown && (
            <div className={`mt-4 pt-3 border-t border-white/20 grid gap-2 text-center animate-in fade-in slide-in-from-top-2 duration-300`} style={{gridTemplateColumns: `repeat(${allCurrencyCodes.length}, minmax(0, 1fr))`}}>
              {allCurrencyCodes.map(code => (
                <div key={code} className="bg-white/5 rounded-lg p-2">
                  <p className="text-[10px] uppercase tracking-wider text-indigo-200 mb-0.5">{code}</p>
                  <p className="font-mono font-bold text-sm">{getCurrencySymbol(code)} {(currencyTotals[code] || 0).toFixed(code === homeCurrency.code ? 0 : 2)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="p-4 max-w-lg mx-auto">
        
        {/* EXPENSES TAB */}
        {activeTab === 'expenses' && (
          <div className="space-y-4 animate-in fade-in duration-300">
            
            {/* Category Filter Bar */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
              <div className="flex gap-2">
                {allFilterOptions.map(cat => (
                  <button 
                    key={cat} 
                    onClick={() => setFilterCategory(cat)}
                    className={`px-4 py-2 rounded-full whitespace-nowrap text-sm font-bold transition-all shadow-sm flex items-center gap-2 ${filterCategory === cat ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}
                  >
                    {cat === 'All' && <Filter size={14} />}
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Subtotal Banner (only shows if filtering a specific category) */}
            {filterCategory !== 'All' && (
              <div className="bg-indigo-50 border border-indigo-100 rounded-2xl p-4 flex justify-between items-center">
                <span className="text-sm font-semibold text-indigo-800 flex items-center gap-2">
                  {getCategoryIcon(filterCategory)} {filterCategory} Total:
                </span>
                <span className="font-mono font-bold text-indigo-900">{homeCurrency.symbol} {calculateSubtotalHome()}</span>
              </div>
            )}

            <div className="flex justify-between items-center pt-2">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Wallet className="text-indigo-600" /> 
                {filterCategory === 'All' ? 'Recent Expenses' : `${filterCategory} Log`}
              </h2>
              <button onClick={() => setShowExpenseModal(true)} className="bg-indigo-600 text-white p-2 rounded-xl shadow-md active:scale-95 transition-transform">
                <Plus size={20} />
              </button>
            </div>

            {filteredExpenses.length === 0 && (
              <div className="text-center py-12 text-slate-400 bg-white rounded-3xl border border-slate-100 border-dashed">
                <Wallet size={48} className="mx-auto mb-2 opacity-20" />
                <p>No expenses found {filterCategory !== 'All' && `for ${filterCategory}`}</p>
              </div>
            )}

            {filteredExpenses.map(exp => (
              <div key={exp.id} className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex justify-between items-center group">
                <div className="flex items-center gap-4">
                  <div className="bg-indigo-50 text-indigo-600 p-3 rounded-xl shrink-0">
                    {getCategoryIcon(exp.category)}
                  </div>
                  <div className="max-w-[120px] sm:max-w-[180px]">
                    <h3 className="font-medium text-slate-800 truncate">{exp.description}</h3>
                    <p className="text-xs text-slate-500">{exp.date} • {exp.category}</p>
                  </div>
                </div>
                <div className="text-right flex flex-col items-end">
                  <p className="font-bold text-slate-900">{exp.currency} {exp.amount.toFixed(2)}</p>
                  <p className="text-xs text-indigo-600">≈ {homeCurrency.symbol} {(exp.amount * (rates[exp.currency] || 1)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                  <div className="flex gap-3 mt-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    <button onClick={() => startEditExpense(exp)} className="text-indigo-400 hover:text-indigo-600 transition-colors">
                      <Pencil size={16} />
                    </button>
                    <button onClick={() => deleteExpense(exp.id)} className="text-red-400 hover:text-red-600 transition-colors">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ITINERARY TAB */}
        {activeTab === 'itinerary' && (
          <div className="space-y-4 animate-in fade-in duration-300">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Calendar className="text-indigo-600" /> Itinerary
              </h2>
              <button onClick={() => setShowItineraryModal(true)} className="bg-indigo-600 text-white p-2 rounded-xl shadow-md active:scale-95 transition-transform">
                <Plus size={20} />
              </button>
            </div>

            {Array.from({ length: Math.max(1, tripDuration || 0) }, (_, i) => `Day ${i + 1}`).map(day => {
              const dayItems = (itinerary || []).filter(i => i.day === day).sort((a,b) => (a.time || "").localeCompare(b.time || ""));
              if (dayItems.length === 0) return null;
              return (
                <div key={day} className="mb-6">
                  <h3 className="text-indigo-600 font-bold mb-3 pl-2 border-l-4 border-indigo-600">{day}</h3>
                  <div className="space-y-3">
                    {dayItems.map(item => (
                      <div key={item.id} className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex gap-4 group">
                        <div className="flex flex-col items-center justify-center min-w-[60px] border-r border-slate-100">
                          <span className="text-sm font-bold">{item.time}</span>
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs uppercase font-bold text-indigo-400">{item.type}</span>
                            <div className="flex gap-3 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                              <button onClick={() => startEditItinerary(item)} className="text-indigo-400 hover:text-indigo-600 transition-colors">
                                <Pencil size={14} />
                              </button>
                              <button onClick={() => deleteItin(item.id)} className="text-red-400 hover:text-red-600 transition-colors">
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                          <h4 className="font-semibold">{item.activity}</h4>
                          <div className="flex items-center gap-1 text-xs text-slate-500 mt-1">
                            <MapPin size={12} /> {item.location}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
            {(itinerary || []).length === 0 && (
              <div className="text-center py-12 text-slate-400 bg-white rounded-3xl border border-slate-100 border-dashed">
                <Calendar size={48} className="mx-auto mb-2 opacity-20" />
                <p>No activities planned yet</p>
              </div>
            )}
          </div>
        )}

        {/* SETTINGS & EXPORT TAB */}
        {activeTab === 'settings' && (
          <div className="space-y-6 animate-in fade-in duration-300">
            
            {/* Custom Categories Section */}
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Tag className="text-indigo-600" /> Expense Categories
            </h2>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-4">
              <div className="flex flex-wrap gap-2">
                {expenseCategories.map(cat => (
                  <div key={cat} className="bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-xl flex items-center gap-2 text-sm font-medium border border-indigo-100">
                    {cat}
                    {expenseCategories.length > 1 && (
                      <button onClick={() => deleteCategory(cat)} className="text-indigo-400 hover:text-red-500 transition-colors">
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <input 
                  type="text" 
                  placeholder="New Category..." 
                  className="flex-1 p-3 bg-slate-50 rounded-xl outline-none focus:ring-2 ring-indigo-500 text-sm"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') addCategory(); }}
                />
                <button 
                  onClick={addCategory}
                  className="bg-indigo-600 text-white px-5 rounded-xl font-bold shadow-md hover:bg-indigo-700 transition-colors"
                >
                  Add
                </button>
              </div>
            </div>

            {/* Trip Settings */}
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Calendar className="text-indigo-600" /> Trip Settings
            </h2>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2 block">Trip Duration (Days)</label>
                <div className="flex items-center gap-4">
                  <input 
                    type="range" 
                    min="1" 
                    max="60" 
                    value={tripDuration} 
                    onChange={(e) => setTripDuration(parseInt(e.target.value, 10))}
                    className="flex-1 h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                  />
                  <span className="bg-indigo-50 text-indigo-700 px-4 py-2 rounded-xl font-bold text-sm border border-indigo-100 min-w-[80px] text-center">
                    {tripDuration} Days
                  </span>
                </div>
              </div>
            </div>

            {/* Currency Settings */}
            <h2 className="text-lg font-semibold flex items-center gap-2 pt-4">
              <Settings className="text-indigo-600" /> Currency Settings
            </h2>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-6">
              <div className="bg-blue-50 p-4 rounded-2xl flex gap-3 text-blue-700">
                <Info size={20} className="shrink-0" />
                <p className="text-xs leading-relaxed">Set your home currency and the currencies you spend in. Set the conversion rates based on what you received from your money changer.</p>
              </div>

              {/* Home Currency */}
              <div className="space-y-3">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Home Currency</label>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <input type="text" placeholder="Code (e.g. LKR)" className="w-full p-3 bg-slate-100 rounded-xl outline-none focus:ring-2 ring-indigo-500 font-mono font-bold text-sm uppercase" defaultValue={homeCurrency.code} key={homeCurrency.code} onChange={e => { const val = e.target.value.trim().toUpperCase(); if (CURRENCY_SYMBOLS[val] && homeCurrency.code !== val) setHomeCurrency({...homeCurrency, symbol: CURRENCY_SYMBOLS[val]}); }} onBlur={e => { const val = e.target.value.trim().toUpperCase(); if (val && val !== homeCurrency.code) updateHomeCurrency({ code: val, ...(CURRENCY_SYMBOLS[val] ? {symbol: CURRENCY_SYMBOLS[val]} : {}) }); }} />
                  </div>
                  <div className="flex-1">
                    <input type="text" placeholder="Symbol (e.g. Rs.)" className="w-full p-3 bg-slate-100 rounded-xl outline-none focus:ring-2 ring-indigo-500 font-bold text-sm" value={homeCurrency.symbol} onChange={e => {
                      const val = e.target.value;
                      setHomeCurrency({...homeCurrency, symbol: val});
                      const foundCode = Object.keys(CURRENCY_SYMBOLS).find(k => CURRENCY_SYMBOLS[k] === val);
                      if (foundCode && !homeCurrency.code) updateHomeCurrency({ code: foundCode, symbol: val });
                    }} />
                  </div>
                </div>
              </div>

              {/* Spending Currencies */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Spending Currencies</label>
                <div className="space-y-3">
                  {spendingCurrencies.map(c => (
                    <div key={c.code} className="bg-slate-50 p-4 rounded-2xl space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="bg-indigo-100 text-indigo-700 px-3 py-1 rounded-lg text-sm font-bold">{c.symbol}</span>
                          <span className="font-bold text-slate-700">{c.code}</span>
                        </div>
                        <button onClick={() => removeSpendingCurrency(c.code)} className="text-red-400 hover:text-red-600 transition-colors p-1">
                          <X size={16} />
                        </button>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 uppercase">1 {c.code} = ? {homeCurrency.code}</label>
                        <input type="number" className="w-full mt-1 p-3 bg-white rounded-xl outline-none focus:ring-2 ring-indigo-500 font-mono font-bold text-lg border border-slate-200" value={c.rate} onChange={e => updateSpendingCurrencyRate(c.code, e.target.value)} />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add new spending currency */}
                <div className="bg-indigo-50/50 p-4 rounded-2xl border border-dashed border-indigo-200 space-y-3">
                  <p className="text-xs font-bold text-indigo-500 uppercase tracking-widest">Add New Currency</p>
                  <div className="grid grid-cols-3 gap-2">
                    <input type="text" placeholder="Code" className="p-3 bg-white rounded-xl outline-none focus:ring-2 ring-indigo-500 text-sm font-mono uppercase border border-slate-200" value={newCurrencyCode} onChange={e => {
                      const val = e.target.value.toUpperCase();
                      setNewCurrencyCode(val);
                      if (CURRENCY_SYMBOLS[val] && !newCurrencySymbol) setNewCurrencySymbol(CURRENCY_SYMBOLS[val]);
                    }} />
                    <input type="text" placeholder="Symbol" className="p-3 bg-white rounded-xl outline-none focus:ring-2 ring-indigo-500 text-sm border border-slate-200" value={newCurrencySymbol} onChange={e => {
                      const val = e.target.value;
                      setNewCurrencySymbol(val);
                      if (!newCurrencyCode) {
                        const foundCode = Object.keys(CURRENCY_SYMBOLS).find(k => CURRENCY_SYMBOLS[k] === val);
                        if (foundCode) setNewCurrencyCode(foundCode);
                      }
                    }} />
                    <input type="number" placeholder="Rate" className="p-3 bg-white rounded-xl outline-none focus:ring-2 ring-indigo-500 text-sm font-mono border border-slate-200" value={newCurrencyRate} onChange={e => setNewCurrencyRate(e.target.value)} />
                  </div>
                  <button onClick={addSpendingCurrency} className="w-full py-3 bg-indigo-600 text-white rounded-xl font-bold shadow-md hover:bg-indigo-700 transition-colors flex items-center justify-center gap-2">
                    <Plus size={16} /> Add Currency
                  </button>
                </div>
              </div>
            </div>

            <h2 className="text-lg font-semibold flex items-center gap-2 pt-4">
              <Database className="text-indigo-600" /> Backup & Restore
            </h2>
            <div className="bg-white p-5 rounded-3xl shadow-sm border border-slate-100 space-y-4">
              <p className="text-xs text-slate-500 leading-relaxed">
                Save your entire trip database to a file or restore from a previous backup. This includes all expenses, itinerary items, categories, and currency settings.
              </p>
              <div className="flex gap-3">
                <button 
                  onClick={backupData}
                  className="flex-1 flex items-center justify-center gap-2 bg-indigo-50 text-indigo-700 px-4 py-3 rounded-xl text-sm font-bold hover:bg-indigo-100 transition-colors shadow-sm"
                >
                  <Download size={18} /> Backup Data
                </button>
                <div className="flex-1 relative">
                  <input 
                    type="file" 
                    accept=".json" 
                    onChange={restoreData}
                    className="absolute inset-0 opacity-0 cursor-pointer z-10"
                    id="restore-upload"
                  />
                  <label 
                    htmlFor="restore-upload"
                    className="flex items-center justify-center gap-2 bg-slate-50 text-slate-700 px-4 py-3 rounded-xl text-sm font-bold hover:bg-slate-100 transition-colors border border-slate-200 cursor-pointer shadow-sm w-full h-full"
                  >
                    <Upload size={18} /> Restore Data
                  </label>
                </div>
              </div>
            </div>

            <h2 className="text-lg font-semibold flex items-center gap-2 pt-4">
              <Download className="text-indigo-600" /> Export Data
            </h2>
            <div className="grid grid-cols-1 gap-4">
              <div className="bg-white p-5 rounded-3xl shadow-sm border border-slate-100 flex flex-col space-y-4">
                <div>
                  <h3 className="font-bold text-slate-800">Export Expenses</h3>
                  <p className="text-xs text-slate-500 mb-3">Select categories to export</p>
                  <div className="flex flex-wrap gap-2 mb-2">
                    {allFilterOptions.map(cat => {
                      const isSelected = exportSelectedCategories.includes('All') ? cat === 'All' : exportSelectedCategories.includes(cat);
                      return (
                        <button
                          key={`export-cat-${cat}`}
                          onClick={() => {
                            if (cat === 'All') {
                              setExportSelectedCategories(['All']);
                            } else {
                              let newSelection = exportSelectedCategories.filter(c => c !== 'All');
                              if (newSelection.includes(cat)) {
                                newSelection = newSelection.filter(c => c !== cat);
                                if (newSelection.length === 0) newSelection = ['All'];
                              } else {
                                newSelection = [...newSelection, cat];
                              }
                              setExportSelectedCategories(newSelection);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${isSelected ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-4 border-t border-slate-100">
                  <div>
                    <h3 className="font-bold text-slate-800">Expenses Log</h3>
                    <p className="text-xs text-slate-500">{expensesToExport.length} records selected</p>
                  </div>
                  <div className="flex gap-2 w-full sm:w-auto">
                    <button onClick={() => exportToCSV('expenses')} className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-green-50 text-green-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-green-100 transition-colors">
                      <FileSpreadsheet size={16} /> Excel
                    </button>
                    <button onClick={() => setPrintMode('expenses')} className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-red-50 text-red-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-red-100 transition-colors">
                      <FileText size={16} /> PDF
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 rounded-3xl shadow-sm border border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-bold text-slate-800">Travel Itinerary</h3>
                  <p className="text-xs text-slate-500">{itinerary.length} activities planned</p>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                  <button onClick={() => exportToCSV('itinerary')} className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-green-50 text-green-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-green-100 transition-colors">
                    <FileSpreadsheet size={16} /> Excel
                  </button>
                  <button onClick={() => setPrintMode('itinerary')} className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-red-50 text-red-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-red-100 transition-colors">
                    <FileText size={16} /> PDF
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ANALYTICS TAB */}
        {activeTab === 'analytics' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-10">
            {/* Hero Section */}
            <div className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-700 to-purple-800 p-8 rounded-[2.5rem] shadow-2xl text-white">
              <div className="relative z-10">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] opacity-70 mb-2">Total Trip Investment</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-5xl font-black font-mono tracking-tighter">
                    {homeCurrency.symbol}{analytics.totalSpent.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </span>
                  <span className="text-indigo-200 font-bold text-sm">Total</span>
                </div>
                
                <div className="mt-8 grid grid-cols-2 gap-4">
                  <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3 border border-white/10">
                    <p className="text-[9px] font-bold uppercase tracking-wider opacity-60 mb-1">Daily Average</p>
                    <p className="text-lg font-bold font-mono">
                      {homeCurrency.symbol}{analytics.avgPerDay.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </p>
                  </div>
                  <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3 border border-white/10">
                    <p className="text-[9px] font-bold uppercase tracking-wider opacity-60 mb-1">Top Category</p>
                    <p className="text-sm font-bold truncate">
                      {analytics.topCategory ? analytics.topCategory.name : 'N/A'}
                    </p>
                  </div>
                </div>
              </div>
              
              {/* Decorative background elements */}
              <div className="absolute -top-12 -right-12 w-48 h-48 bg-white/10 rounded-full blur-3xl"></div>
              <div className="absolute -bottom-12 -left-12 w-48 h-48 bg-purple-500/20 rounded-full blur-3xl"></div>
            </div>

            {/* Secondary Stats */}
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white p-5 rounded-3xl shadow-sm border border-slate-100 group hover:border-indigo-200 transition-colors">
                <div className="flex justify-between items-start mb-2">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Transactions</p>
                  <div className="p-1.5 bg-indigo-50 rounded-lg text-indigo-600">
                    <Wallet size={14} />
                  </div>
                </div>
                <p className="text-2xl font-black text-slate-800 font-mono">{expenses.length}</p>
                <p className="text-[10px] text-slate-400 mt-1">Logged expenses</p>
              </div>
              <div className="bg-white p-5 rounded-3xl shadow-sm border border-slate-100 group hover:border-red-200 transition-colors">
                <div className="flex justify-between items-start mb-2">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Peak Day</p>
                  <div className="p-1.5 bg-red-50 rounded-lg text-red-600">
                    <Calendar size={14} />
                  </div>
                </div>
                <p className="text-sm font-black text-slate-800 truncate">
                  {analytics.dailyData.length > 0 
                    ? analytics.dailyData.reduce((prev, current) => (prev.total > current.total) ? prev : current).date 
                    : 'N/A'}
                </p>
                <p className="text-[10px] text-slate-400 mt-1">Highest spending</p>
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-100">
              <h3 className="text-sm font-black text-slate-800 mb-6 flex items-center gap-2">
                <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
                  <Tag size={18} />
                </div>
                Category Breakdown
              </h3>
              <div className="space-y-6">
                {analytics.categoryBreakdown.filter(c => c.total > 0).map(cat => (
                  <div key={cat.name} className="space-y-2">
                    <div className="flex justify-between items-end">
                      <span className="flex items-center gap-2 text-xs font-bold text-slate-700">
                        <span className="text-lg">{getCategoryIcon(cat.name)}</span>
                        {cat.name}
                      </span>
                      <div className="text-right">
                        <p className="text-xs font-black text-slate-900">{homeCurrency.symbol}{cat.total.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
                        <p className="text-[10px] font-bold text-slate-400">{cat.percentage.toFixed(1)}%</p>
                      </div>
                    </div>
                    <div className="h-3 w-full bg-slate-50 rounded-full overflow-hidden border border-slate-100">
                      <div 
                        className="h-full bg-gradient-to-r from-indigo-500 to-purple-600 rounded-full transition-all duration-1000 ease-out shadow-sm" 
                        style={{ width: `${cat.percentage}%` }}
                      ></div>
                    </div>
                  </div>
                ))}
                {expenses.length === 0 && (
                  <div className="text-center py-8">
                    <PieChart size={40} className="mx-auto mb-2 opacity-10 text-slate-400" />
                    <p className="text-xs font-bold text-slate-400">No data to display yet</p>
                  </div>
                )}
              </div>
            </div>

            {/* Daily Trend Chart */}
            <div className="bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-100">
              <h3 className="text-sm font-black text-slate-800 mb-8 flex items-center gap-2">
                <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
                  <BarChart3 size={18} />
                </div>
                Daily Spending Trend
              </h3>
              <div className="overflow-x-auto pb-4 pt-8 no-scrollbar">
                <div className="flex items-stretch justify-start gap-3 h-40 px-2 min-w-full w-max">
                  {analytics.dailyData.map((d, i) => {
                    const height = analytics.maxDaily > 0 ? (d.total / analytics.maxDaily) * 100 : 0;
                    return (
                      <div key={i} className="flex-1 flex flex-col justify-end items-center group min-w-[36px] max-w-[60px]">
                        {/* Bar Area */}
                        <div className="relative w-full flex-1 flex items-end">
                          <div className="absolute -top-10 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] font-bold px-2.5 py-1.5 rounded-xl opacity-0 group-hover:opacity-100 transition-all duration-300 whitespace-nowrap z-30 pointer-events-none shadow-xl scale-90 group-hover:scale-100">
                            {homeCurrency.symbol}{d.total.toLocaleString()}
                            <div className="absolute bottom-[-4px] left-1/2 -translate-x-1/2 w-2 h-2 bg-slate-900 rotate-45"></div>
                          </div>
                          <div 
                            className="w-full bg-red-500 group-hover:from-red-500 group-hover:to-orange-500 group-hover:bg-gradient-to-t rounded-t-lg transition-all duration-500 ease-out relative overflow-hidden shadow-sm" 
                            style={{ height: `${height}%`, minHeight: d.total > 0 ? '4px' : '0px' }}
                          >
                            <div className="absolute inset-0 bg-white/20 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                          </div>
                        </div>
                        {/* Label Area */}
                        <div className="h-8 w-full relative mt-2">
                          <span className="absolute top-1 left-1/2 text-[9px] font-bold text-slate-400 origin-top-left rotate-45 whitespace-nowrap">
                            {d.date.split('-').slice(1).join('/')}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  {analytics.dailyData.length === 0 && (
                    <div className="w-full text-center py-10">
                      <BarChart3 size={40} className="mx-auto mb-2 opacity-10 text-slate-400" />
                      <p className="text-xs font-bold text-slate-400">Add expenses to see trend</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Nav Bar */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white/80 backdrop-blur-lg border-t border-slate-200 px-4 py-3 flex justify-around items-center z-20">
        <button onClick={() => setActiveTab('expenses')} className={`flex flex-col items-center gap-1 transition-all ${activeTab === 'expenses' ? 'text-indigo-600 scale-110' : 'text-slate-400'}`}>
          <Wallet size={20} />
          <span className="text-[10px] font-bold uppercase tracking-widest">Expenses</span>
        </button>
        <button onClick={() => setActiveTab('itinerary')} className={`flex flex-col items-center gap-1 transition-all ${activeTab === 'itinerary' ? 'text-indigo-600 scale-110' : 'text-slate-400'}`}>
          <Calendar size={20} />
          <span className="text-[10px] font-bold uppercase tracking-widest">Itinerary</span>
        </button>
        <button onClick={() => setActiveTab('analytics')} className={`flex flex-col items-center gap-1 transition-all ${activeTab === 'analytics' ? 'text-indigo-600 scale-110' : 'text-slate-400'}`}>
          <BarChart3 size={20} />
          <span className="text-[10px] font-bold uppercase tracking-widest">Analytics</span>
        </button>
        <button onClick={() => setActiveTab('settings')} className={`flex flex-col items-center gap-1 transition-all ${activeTab === 'settings' ? 'text-indigo-600 scale-110' : 'text-slate-400'}`}>
          <Settings size={20} />
          <span className="text-[10px] font-bold uppercase tracking-widest">Settings</span>
        </button>
      </nav>

      {/* Expense Modal */}
      {showExpenseModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl animate-in slide-in-from-bottom duration-300">
            <h3 className="text-xl font-bold mb-4">{editingExpenseId ? 'Edit Expense' : 'Add Expense'}</h3>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Date</label>
                  <input type="date" className="w-full mt-1 p-3 bg-slate-100 rounded-xl outline-none focus:ring-2 ring-indigo-500" value={newExp.date} onChange={e => setNewExp({...newExp, date: e.target.value})} />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Description</label>
                  <input type="text" className="w-full mt-1 p-3 bg-slate-100 rounded-xl outline-none focus:ring-2 ring-indigo-500" value={newExp.description} onChange={e => setNewExp({...newExp, description: e.target.value})} placeholder="e.g. MRT Fare" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Amount</label>
                  <input type="number" className="w-full mt-1 p-3 bg-slate-100 rounded-xl outline-none focus:ring-2 ring-indigo-500" value={newExp.amount} onChange={e => setNewExp({...newExp, amount: e.target.value})} placeholder="0.00" />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Currency</label>
                  <select className="w-full mt-1 p-3 bg-slate-100 rounded-xl outline-none focus:ring-2 ring-indigo-500" value={newExp.currency} onChange={e => setNewExp({...newExp, currency: e.target.value})}>
                    {allCurrencyCodes.map(code => (
                      <option key={code} value={code}>{code} ({getCurrencySymbol(code)})</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 uppercase">Category</label>
                <div className="flex gap-2 mt-2 overflow-x-auto pb-2 no-scrollbar">
                  {expenseCategories.map(cat => (
                    <button 
                      key={cat} 
                      onClick={() => setNewExp({...newExp, category: cat})} 
                      className={`px-4 py-2 rounded-full whitespace-nowrap text-sm font-medium transition-colors ${newExp.category === cat ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={closeExpenseModal} className="flex-1 py-3 font-bold text-slate-500 hover:bg-slate-50 rounded-xl transition-colors">Cancel</button>
                <button onClick={handleExpenseSave} className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold shadow-lg hover:bg-indigo-700 transition-colors">
                  {editingExpenseId ? 'Update' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Itinerary Modal */}
      {showItineraryModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl animate-in slide-in-from-bottom duration-300">
            <h3 className="text-xl font-bold mb-4">{editingItinId ? 'Edit Activity' : 'Plan Activity'}</h3>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Day</label>
                  <select className="w-full mt-1 p-3 bg-slate-100 rounded-xl outline-none focus:ring-2 ring-indigo-500" value={newItin.day} onChange={e => setNewItin({...newItin, day: e.target.value})}>
                    {Array.from({ length: tripDuration }, (_, i) => i + 1).map(d => <option key={d} value={`Day ${d}`}>Day {d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Time</label>
                  <input type="time" className="w-full mt-1 p-3 bg-slate-100 rounded-xl outline-none focus:ring-2 ring-indigo-500" value={newItin.time} onChange={e => setNewItin({...newItin, time: e.target.value})} />
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 uppercase">Activity Name</label>
                <input type="text" className="w-full mt-1 p-3 bg-slate-100 rounded-xl outline-none focus:ring-2 ring-indigo-500" value={newItin.activity} onChange={e => setNewItin({...newItin, activity: e.target.value})} placeholder="e.g. Petronas Twin Towers" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 uppercase">Location</label>
                <input type="text" className="w-full mt-1 p-3 bg-slate-100 rounded-xl outline-none focus:ring-2 ring-indigo-500" value={newItin.location} onChange={e => setNewItin({...newItin, location: e.target.value})} placeholder="e.g. Kuala Lumpur" />
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={closeItineraryModal} className="flex-1 py-3 font-bold text-slate-500 hover:bg-slate-50 rounded-xl transition-colors">Cancel</button>
                <button onClick={handleItinerarySave} className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold shadow-lg hover:bg-indigo-700 transition-colors">
                  {editingItinId ? 'Update' : 'Add to Trip'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;