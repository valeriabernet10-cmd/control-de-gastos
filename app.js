// App logic for the personal expenses dashboard
// Uses localStorage as backend mock. Clean, commented and modular for extension.

const CATEGORIES = ["Comida","Transporte","Vivienda","Salud","Entretenimiento","Educación","Otros"]

// default palette (morada, azul, verde, plus accents)
const PALETTE = ['#7c5cff','#06b6d4','#10b981','#f97316','#ef4444','#8b5cf6','#f59e0b']

// Utility helpers
const $ = (sel, ctx = document) => ctx.querySelector(sel)
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel))
const fmt = v => (typeof v === 'number' ? v.toLocaleString(undefined,{style:'currency',currency:'USD'}) : v)

// Storage wrapper
const DB = {
  key: 'fintrack.v1',
  load(){
    try{
        return JSON.parse(localStorage.getItem(this.key) || 'null') || {transactions:[], budget: null, initialBalance:0}
    }catch(e){
      console.error('Load error',e)
        return {transactions:[], budget:null, initialBalance:0}
    }
  },
  save(state){
    localStorage.setItem(this.key, JSON.stringify(state))
  }
}

// State
let state = DB.load()

// Elements
const totalIncomeEl = $('#totalIncome')
const totalExpensesEl = $('#totalExpenses')
const balanceEl = $('#balance')
const budgetEl = $('#budget')
const movementsList = $('#movementsList')
const allMovements = $('#allMovements')
const newTxBtn = $('#newTxBtn')
const modal = $('#modal')
const txForm = $('#txForm')
const txType = $('#txType')
const txCategory = $('#txCategory')
const txAmount = $('#txAmount')
const txNote = $('#txNote')
const txDate = $('#txDate')
const themeSwitch = $('#themeSwitch')
const searchInput = $('#searchInput')
const exportPdf = $('#exportPdf')
const exportCsv = $('#exportCsv')
const filterType = $('#filterType')
const filterCategory = $('#filterCategory')
const filterDateFrom = $('#filterDateFrom')
const filterDateTo = $('#filterDateTo')
const applyFilters = $('#applyFilters')
const clearFilters = $('#clearFilters')
const budgetInput = $('#budgetInput')
const saveBudget = $('#saveBudget')
const initialBalanceInput = $('#initialBalanceInput')
const saveInitialBalance = $('#saveInitialBalance')

// Charts
let pieChart = null
let barChart = null

// Initialization
function init(){
  // populate categories
  CATEGORIES.forEach(cat=>{
    const o = document.createElement('option')
    o.value = cat
    o.textContent = cat
    txCategory.appendChild(o)
  })

  // populate filter categories
  const def = document.createElement('option')
  def.value = 'all'
  def.textContent = 'Todas las categorías'
  filterCategory.appendChild(def)
  CATEGORIES.forEach(cat=>{
    const o = document.createElement('option')
    o.value = cat
    o.textContent = cat
    filterCategory.appendChild(o)
  })

  // default date
  txDate.value = new Date().toISOString().slice(0,16)

  // theme
  themeSwitch.addEventListener('change',toggleTheme)
  // nav
  $$('.nav-item').forEach(btn=>btn.addEventListener('click', navClick))
  // modal
  newTxBtn.addEventListener('click', ()=>openModal())
  $('#cancelModal').addEventListener('click', closeModal)
  txForm.addEventListener('submit', onSubmitTx)
  // search
  searchInput.addEventListener('input', onSearch)
  // exports
  exportCsv.addEventListener('click', exportCSV)
  exportPdf.addEventListener('click', exportPDF)
  // filters
  applyFilters.addEventListener('click', applyFilterAction)
  clearFilters.addEventListener('click', clearFiltersAction)
  saveBudget.addEventListener('click', saveBudgetAction)
  saveInitialBalance.addEventListener('click', saveInitialBalanceAction)

  // initial render
  // seed demo data if empty
  if(!state.transactions || state.transactions.length === 0){
    seedDemoData()
  }
  render()

  // FAB
  const fab = document.getElementById('fab')
  if(fab) fab.addEventListener('click', ()=>openModal())
}

function seedDemoData(){
  const now = new Date()
  const sample = [
    {id:'tx_'+(Date.now()-60000*1), type:'income', category:'Sueldo', title:'Sueldo Abril', amount:1500, note:'Pago mensual', date:new Date(now.getTime()-1000*60*60*24*10).toISOString()},
    {id:'tx_'+(Date.now()-60000*2), type:'expense', category:'Comida', title:'Cena con amigos', amount:-45.5, note:'Restaurante', date:new Date(now.getTime()-1000*60*60*24*4).toISOString()},
    {id:'tx_'+(Date.now()-60000*3), type:'expense', category:'Transporte', title:'Metro y taxi', amount:-12.2, note:'Viajes', date:new Date(now.getTime()-1000*60*60*24*2).toISOString()},
    {id:'tx_'+(Date.now()-60000*4), type:'expense', category:'Vivienda', title:'Alquiler', amount:-650, note:'Pago mensual', date:new Date(now.getTime()-1000*60*60*24*20).toISOString()},
  ]
  // normalize categories to existing ones or map Sueldo->Otros
  sample.forEach(s => {
    if(!CATEGORIES.includes(s.category)) s.category = 'Otros'
  })
  state.transactions = sample
  state.initialBalance = 200
  DB.save(state)
}

// Navigation
function navClick(e){
  const section = e.currentTarget.dataset.section
  $$('.nav-item').forEach(n=>n.classList.remove('active'))
  e.currentTarget.classList.add('active')
  $$('.section').forEach(s=>s.classList.remove('active'))
  $(`#${section}`).classList.add('active')
}

// Theme toggle
function toggleTheme(){
  document.body.classList.toggle('dark', themeSwitch.checked)
}

// Modal
function openModal(tx){
  modal.classList.remove('hidden')
  if(tx){
    $('#modalTitle').textContent = 'Editar movimiento'
    txType.value = tx.type
    txCategory.value = tx.category
    txAmount.value = Math.abs(tx.amount)
    txNote.value = tx.note || ''
    txDate.value = new Date(tx.date).toISOString().slice(0,16)
    txForm.dataset.editId = tx.id
  }else{
    $('#modalTitle').textContent = 'Nuevo movimiento'
    txForm.removeAttribute('data-edit-id')
    txType.value = 'expense'
    txCategory.value = CATEGORIES[0]
    txAmount.value = ''
    txNote.value = ''
    txDate.value = new Date().toISOString().slice(0,16)
  }
}
function closeModal(){
  modal.classList.add('hidden')
}

// CRUD
function onSubmitTx(e){
  e.preventDefault()
  const type = txType.value
  const category = txCategory.value
  const amount = parseFloat(txAmount.value)
  if(isNaN(amount) || amount <= 0) return alert('Monto inválido')
  const note = txNote.value
  const date = new Date(txDate.value).toISOString()

  const editId = txForm.dataset.editId
  if(editId){
    // edit
    state.transactions = state.transactions.map(t => t.id === editId ? {...t, type, category, amount: type === 'expense' ? -Math.abs(amount) : Math.abs(amount), note, date} : t)
  }else{
    const tx = {id: 'tx_' + Date.now(), type, category, amount: type === 'expense' ? -Math.abs(amount) : Math.abs(amount), note, date}
    state.transactions.push(tx)
  }
  DB.save(state)
  closeModal()
  render()
}

function deleteTx(id){
  if(!confirm('Eliminar movimiento?')) return
  state.transactions = state.transactions.filter(t => t.id !== id)
  DB.save(state)
  render()
}

function editTx(id){
  const tx = state.transactions.find(t => t.id === id)
  if(tx) openModal(tx)
}

// Render
function render(){
  // metrics
  const incomes = state.transactions.filter(t => t.amount > 0).reduce((s,t)=>s+t.amount,0)
  const expenses = state.transactions.filter(t => t.amount < 0).reduce((s,t)=>s+t.amount,0)
  totalIncomeEl.textContent = fmt(incomes)
  totalExpensesEl.textContent = fmt(Math.abs(expenses))
  const balance = (state.initialBalance || 0) + incomes + expenses
  balanceEl.textContent = fmt(balance)
  // hero balance
  const hero = document.getElementById('heroBalance')
  if(hero) hero.textContent = fmt(balance)
  budgetEl.textContent = state.budget ? fmt(state.budget) : '—'

  // recent movements
  const recent = state.transactions.slice().sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,8)
  movementsList.innerHTML = ''
  recent.forEach(t => movementsList.appendChild(renderMovement(t)))

  // all movements
  allMovements.innerHTML = ''
  const byDate = state.transactions.slice().sort((a,b)=>new Date(b.date)-new Date(a.date))
  byDate.forEach(t => allMovements.appendChild(renderMovement(t, true)))

  // charts
  renderCharts()
}

function renderMovement(t, verbose=false){
  const el = document.createElement('div')
  el.className = 'movement'
  const left = document.createElement('div')
  left.className = 'left'
  const cat = document.createElement('div')
  cat.className = 'category'
  cat.textContent = t.category
  cat.setAttribute('data-cat', t.category)
  // show title as tooltip
  if(t.title) cat.title = t.title
  const mid = document.createElement('div')
  mid.innerHTML = `<div style="font-weight:600">${t.title || ''}</div><div style="font-size:12px;color:var(--muted)">${new Date(t.date).toLocaleString()}</div><div style="font-size:13px;color:var(--muted)">${t.note || ''}</div>`
  left.appendChild(cat)
  left.appendChild(mid)

  const right = document.createElement('div')
  right.className = 'right'
  const amt = document.createElement('div')
  amt.className = `amount ${t.amount < 0 ? 'expense' : 'income'}`
  amt.textContent = fmt(t.amount)
  const controls = document.createElement('div')
  controls.style.display = 'flex'
  controls.style.gap = '8px'
  const editBtn = document.createElement('button')
  editBtn.textContent = 'Editar'
  editBtn.addEventListener('click',()=>editTx(t.id))
  const delBtn = document.createElement('button')
  delBtn.textContent = 'Eliminar'
  delBtn.addEventListener('click',()=>deleteTx(t.id))
  controls.appendChild(editBtn)
  controls.appendChild(delBtn)

  right.appendChild(amt)
  if(verbose) right.appendChild(controls)

  el.appendChild(left)
  el.appendChild(right)
  return el
}

// Charts
function renderCharts(){
  const categories = CATEGORIES
  const sums = categories.map(cat => state.transactions.filter(t=>t.category===cat).reduce((s,t)=>s+t.amount,0))
  const expenseSums = categories.map((cat,i)=> Math.abs(Math.min(0, sums[i])))
  // pie (expenses by category)
  const pieCtx = $('#pieChart').getContext('2d')
  if(pieChart) pieChart.destroy()
  pieChart = new Chart(pieCtx,{
    type: 'pie',
    data:{labels:categories,datasets:[{data:expenseSums,backgroundColor: PALETTE}]},
    options:{plugins:{legend:{position:'bottom'}}}
  })

  // bar (monthly evolution)
  const months = getLastMonths(6)
  const incomeByMonth = months.map(m => sumByMonth(m, t=>t.amount>0 ? t.amount : 0))
  const expenseByMonth = months.map(m => Math.abs(sumByMonth(m, t=>t.amount<0 ? t.amount : 0)))
  const barCtx = $('#barChart').getContext('2d')
  if(barChart) barChart.destroy()
  barChart = new Chart(barCtx,{type:'bar',data:{labels:months.map(m=>m.label),datasets:[{label:'Ingresos',data:incomeByMonth,backgroundColor:'rgba(124,92,255,0.9)'},{label:'Gastos',data:expenseByMonth,backgroundColor:'rgba(16,185,129,0.9)'}]},options:{responsive:true,plugins:{legend:{position:'bottom'}}}})
}

function generateColors(n){
  const palette = ['#6366f1','#f97316','#10b981','#ef4444','#06b6d4','#8b5cf6','#f59e0b']
  const res = []
  for(let i=0;i<n;i++) res.push(palette[i % palette.length])
  return res
}

function getLastMonths(count){
  const res = []
  const now = new Date()
  for(let i=count-1;i>=0;i--){
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    res.push({date: d, label: d.toLocaleString(undefined,{month:'short',year:'numeric'}), key: `${d.getFullYear()}-${d.getMonth()+1}`})
  }
  return res
}
function sumByMonth(monthObj, selector){
  const key = monthObj.key
  return state.transactions.reduce((s,t)=>{
    const d = new Date(t.date)
    const k = `${d.getFullYear()}-${d.getMonth()+1}`
    return k === key ? s + selector(t) : s
  },0)
}

// Search
function onSearch(e){
  const q = e.target.value.toLowerCase()
  const filtered = state.transactions.filter(t => [t.category, t.note, t.type].join(' ').toLowerCase().includes(q))
  allMovements.innerHTML = ''
  filtered.sort((a,b)=>new Date(b.date)-new Date(a.date)).forEach(t=>allMovements.appendChild(renderMovement(t,true)))
}

// Filters
function applyFilterAction(){
  const type = filterType.value
  const category = filterCategory.value
  const from = filterDateFrom.value ? new Date(filterDateFrom.value) : null
  const to = filterDateTo.value ? new Date(filterDateTo.value) : null
  let filtered = state.transactions.slice()
  if(type !== 'all') filtered = filtered.filter(t => t.type === type)
  if(category !== 'all') filtered = filtered.filter(t => t.category === category)
  if(from) filtered = filtered.filter(t => new Date(t.date) >= from)
  if(to) filtered = filtered.filter(t => new Date(t.date) <= to)
  allMovements.innerHTML = ''
  filtered.sort((a,b)=>new Date(b.date)-new Date(a.date)).forEach(t=>allMovements.appendChild(renderMovement(t,true)))
}
function clearFiltersAction(){
  filterType.value = 'all'
  filterCategory.value = 'all'
  filterDateFrom.value = ''
  filterDateTo.value = ''
  render()
}

// Export CSV
function exportCSV(){
  const header = ['id','type','category','amount','note','date']
  const rows = state.transactions.map(t=>[t.id,t.type,t.category,t.amount,t.note || '',t.date])
  const csv = [header,...rows].map(r=>r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n')
  const blob = new Blob([csv],{type:'text/csv;charset=utf-8;'})
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `fintrack_export_${Date.now()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

// Export PDF (screenshot of dashboard)
async function exportPDF(){
  const el = document.querySelector('.main')
  const canvas = await html2canvas(el, {scale:2})
  const img = canvas.toDataURL('image/png')
  const { jsPDF } = window.jspdf
  const pdf = new jsPDF('landscape','pt','a4')
  const w = pdf.internal.pageSize.getWidth()
  const h = pdf.internal.pageSize.getHeight()
  pdf.addImage(img,'PNG',0,0,w,h)
  pdf.save(`fintrack_report_${Date.now()}.pdf`)
}

// Budget
function saveBudgetAction(){
  const v = parseFloat(budgetInput.value)
  if(isNaN(v)) return alert('Presupuesto inválido')
  state.budget = v
  DB.save(state)
  render()
}

function saveInitialBalanceAction(){
  const v = parseFloat(initialBalanceInput.value)
  if(isNaN(v)) return alert('Saldo inicial inválido')
  state.initialBalance = v
  DB.save(state)
  render()
}

// Helpers to update todo list states

// Start app
init()

// Expose some helpers to window for debugging
window.FinTrack = {state,DB,render,exportCSV,exportPDF}
