import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Alert, Button, Card, ConfigProvider, Input, Select, Spin, Typography } from 'antd';
import { ArrowDownUp, RefreshCw, Sparkles } from 'lucide-react';
import 'antd/dist/reset.css';
import './style.css';

function App() {
  const [currencies, setCurrencies] = useState([]);
  const [base, setBase] = useState('USD');
  const [quote, setQuote] = useState('EUR');
  const [amount, setAmount] = useState('1');
  const [table, setTable] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = async () => {
    setLoading(true); setError('');
    try {
      const [currencyResponse, ratesResponse] = await Promise.all([fetch('/api/currencies'), fetch(`/api/rates?base=${base}`)]);
      const currencyData = await currencyResponse.json(); const ratesData = await ratesResponse.json();
      if (!currencyResponse.ok) throw new Error(currencyData.error || 'Rates are not ready yet.');
      if (!ratesResponse.ok) throw new Error(ratesData.error || 'Could not load exchange rates.');
      setCurrencies(currencyData.currencies); setTable(ratesData);
    } catch (e) { setError(e.message || 'Could not connect to Tiptabs.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [base]);
  const result = useMemo(() => {
    const n = Number(amount), r = Number(table?.rates?.[quote]);
    return Number.isFinite(n) && Number.isFinite(r) ? (n * r).toLocaleString(undefined, { maximumFractionDigits: 4 }) : '—';
  }, [amount, quote, table]);
  const options = currencies.map(value => ({ value, label: value }));
  const swap = () => { setBase(quote); setQuote(base); };
  return <ConfigProvider theme={{ token: { colorPrimary: '#5848e8', borderRadius: 12, fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' } }}>
    <main className="page"><header className="topbar"><a className="brand" href="/"><span className="brand-icon">T</span>tiptabs</a><span className="top-note"><span className="online-dot"/> Reference rates</span></header>
      <section className="hero"><div className="eyebrow"><Sparkles size={14}/> SIMPLE CURRENCY CONVERSION</div><Typography.Title>Money moves.<br/><span>Know what it’s worth.</span></Typography.Title><Typography.Paragraph>Clear exchange rates for wherever life takes you.</Typography.Paragraph></section>
      <Card className="converter" bordered={false}><div className="card-heading"><div><Typography.Title level={4}>Convert currency</Typography.Title><Typography.Text type="secondary">Fast, simple, and up to date.</Typography.Text></div><Button aria-label="Refresh rates" type="text" icon={<RefreshCw size={17}/>} onClick={load}/></div>
        {error && <Alert className="alert" type="warning" showIcon message={error} action={<Button size="small" onClick={load}>Retry</Button>}/>}
        <div className="field-label">YOU SEND</div><div className="currency-field"><Input aria-label="Amount to convert" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="1.00"/><Select aria-label="From currency" showSearch optionFilterProp="label" value={base} options={options} onChange={setBase} /></div>
        <div className="swap-row"><span className="rule"/><Button className="swap-button" shape="circle" icon={<ArrowDownUp size={17}/>} onClick={swap} aria-label="Swap currencies"/><span className="rule"/></div>
        <div className="field-label">RECIPIENT GETS</div><div className="currency-field result-field"><div className="result-value">{loading ? <Spin size="small"/> : result}</div><Select aria-label="To currency" showSearch optionFilterProp="label" value={quote} options={options} onChange={setQuote}/></div>
        <div className="rate-info">{table && !loading && <><span>1 {base} = {Number(table.rates?.[quote] || 1).toLocaleString(undefined,{maximumFractionDigits:6})} {quote}</span><span className="rate-date">{table.stale ? 'Possibly stale · ' : 'Reference rate · '}{table.date}</span></>}</div>
      </Card><footer>Rates are for reference and may not reflect the rate offered by your bank.</footer>
    </main></ConfigProvider>;
}
createRoot(document.getElementById('root')).render(<App/>);
