import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Alert, Button, Card, ConfigProvider, Input, Select, Spin, Typography } from 'antd';
import { ArrowDownUp, RefreshCw, Sparkles } from 'lucide-react';
import countryToCurrency from 'country-to-currency';
import 'flag-icons/css/flag-icons.min.css';
import 'antd/dist/reset.css';
import './style.css';

const countriesByCurrency = Object.entries(countryToCurrency).reduce((result, [country, currency]) => {
  (result[currency] ||= []).push(country);
  return result;
}, {});
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const currencyNames = new Intl.DisplayNames(['en'], { type: 'currency' });
const preferredRegions = { USD: 'US', EUR: 'EU', GBP: 'GB', CAD: 'CA', AUD: 'AU', NZD: 'NZ', XAF: 'CM', XOF: 'SN', XCD: 'AG', XPF: 'PF' };

function getCurrencyMetadata(code) {
  const countries = [...(countriesByCurrency[code] || [])].sort();
  const preferred = preferredRegions[code];
  if (preferred === 'EU') return { name: 'Euro', region: 'Euro area', flags: ['EU'], countries };
  const primary = preferred && countries.includes(preferred)
    ? preferred
    : countries.find(country => code.startsWith(country)) || countries[0];
  const orderedCountries = primary ? [primary, ...countries.filter(country => country !== primary)] : [];
  const name = currencyNames.of(code);
  let region = 'No country mapping';
  if (countries.length === 1) region = regionNames.of(countries[0]);
  if (countries.length > 1) region = `${regionNames.of(primary)} + ${countries.length - 1} others`;
  if (code === 'USD' && countries.length > 1) region = `United States + ${countries.length - 1} others`;
  if (code === 'XAF') region = 'Central Africa';
  if (code === 'XOF') region = 'West Africa';
  if (code === 'XCD') region = 'Eastern Caribbean';
  return {
    name: name && name.toUpperCase() !== code ? name : 'Other currency',
    region,
    flags: orderedCountries.slice(0, 2),
    countries: orderedCountries,
  };
}

function CurrencyChoice({ code, compact = false }) {
  const metadata = getCurrencyMetadata(code);
  const flags = metadata.flags
    .filter(region => /^[A-Z]{2}$/.test(region))
    .map(region => <span key={region} className={`fi fi-${region.toLowerCase()}`} aria-hidden="true" />);
  if (compact) {
    return <span className="currency-selected"><span className="currency-flags">{flags[0]}</span><span>{code}</span></span>;
  }
  return <span className="currency-option" title={metadata.countries.map(region => regionNames.of(region)).join(', ')}>
    <span className="currency-option-main"><span className="currency-flags">{flags}</span><strong>{code}</strong><span>{metadata.name}</span></span>
    <span className="currency-region">{metadata.region}</span>
  </span>;
}

function App() {
  const [currencies, setCurrencies] = useState([]);
  const [base, setBase] = useState('USD');
  const [quote, setQuote] = useState('EUR');
  const [amount, setAmount] = useState('1');
  const [tipPercentage, setTipPercentage] = useState('0');
  const [table, setTable] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [buildInfo, setBuildInfo] = useState(null);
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
  useEffect(() => { fetch('/api/build-info').then(response => response.ok ? response.json() : null).then(setBuildInfo).catch(() => {}); }, []);
  const totals = useMemo(() => {
    const enteredAmount = Number(amount), rate = Number(table?.rates?.[quote]);
    const percentage = Number(tipPercentage);
    if (!Number.isFinite(enteredAmount) || !Number.isFinite(rate) || !Number.isFinite(percentage)) return null;
    const converted = enteredAmount * rate;
    const tip = converted * percentage / 100;
    return { converted, tip, total: converted + tip };
  }, [amount, quote, table, tipPercentage]);
  const formatAmount = (value, digits = 2) => value == null ? '—' : value.toLocaleString(undefined, { maximumFractionDigits: digits });
  const currencySymbol = code => {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
        .formatToParts(0).find(part => part.type === 'currency')?.value || code;
    } catch {
      return code;
    }
  };
  const options = currencies.map(value => ({ value, label: value }));
  const renderCurrencyOption = ({ data }) => <CurrencyChoice code={data.value} />;
  const renderSelectedCurrency = ({ value }) => <CurrencyChoice code={value} compact />;
  const swap = () => { setBase(quote); setQuote(base); };
  return <ConfigProvider theme={{ token: { colorPrimary: '#5848e8', borderRadius: 12, fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' } }}>
    <main className="page"><header className="topbar"><a className="brand" href="/"><span className="brand-icon">T</span>tiptabs</a><span className="top-note"><span className="online-dot"/> Reference rates</span></header>
      <section className="hero"><div className="eyebrow"><Sparkles size={14}/> SIMPLE CURRENCY CONVERSION</div><Typography.Title>Money moves.<br/><span>Know what it’s worth.</span></Typography.Title><Typography.Paragraph>Clear exchange rates for wherever life takes you.</Typography.Paragraph></section>
      <Card className="converter" bordered={false}><div className="card-heading"><div><Typography.Title level={4}>Convert currency</Typography.Title><Typography.Text type="secondary">Fast, simple, and up to date.</Typography.Text></div><Button aria-label="Refresh rates" type="text" icon={<RefreshCw size={17}/>} onClick={load}/></div>
        {error && <Alert className="alert" type="warning" showIcon message={error} action={<Button size="small" onClick={load}>Retry</Button>}/>}
        <div className="field-label">YOU SEND</div><div className="currency-field"><Input aria-label="Amount to convert" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="1.00"/><span className="currency-symbol" aria-hidden="true">{currencySymbol(base)}</span><Select className="currency-select" popupClassName="currency-dropdown" popupMatchSelectWidth={false} aria-label="From currency" showSearch optionFilterProp="label" value={base} options={options} optionRender={renderCurrencyOption} labelRender={renderSelectedCurrency} onChange={setBase} /></div>
        <div className="swap-row"><span className="rule"/><Button className="swap-button" shape="circle" icon={<ArrowDownUp size={17}/>} onClick={swap} aria-label="Swap currencies"/><span className="rule"/></div>
        <div className="field-label">RECIPIENT GETS</div><div className="currency-field result-field"><div className="result-value">{loading ? <Spin size="small"/> : formatAmount(totals?.converted, 4)}</div><span className="currency-symbol" aria-hidden="true">{currencySymbol(quote)}</span><Select className="currency-select" popupClassName="currency-dropdown" popupMatchSelectWidth={false} aria-label="To currency" showSearch optionFilterProp="label" value={quote} options={options} optionRender={renderCurrencyOption} labelRender={renderSelectedCurrency} onChange={setQuote}/></div>
        <div className="rate-info">{table && !loading && <><span>1 {base} = {Number(table.rates?.[quote] || 1).toLocaleString(undefined,{maximumFractionDigits:6})} {quote}</span><span className="rate-date">{table.stale ? 'Possibly stale · ' : 'Reference rate · '}{table.date}</span></>}</div>
        <section className="tip-section" aria-label="Add a tip">
          <div className="tip-heading"><div><div className="tip-title">Add a tip</div><div className="tip-help">Optional, based on your amount</div></div><Input aria-label="Tip percentage" type="number" min="0" max="100" step="1" value={tipPercentage} onChange={event => { const value = event.target.value; if (value === '' || (Number(value) >= 0 && Number(value) <= 100)) setTipPercentage(value); }} suffix="%"/></div>
          <div className="tip-totals"><div><span>Converted amount</span><span>{formatAmount(totals?.converted)} {quote}</span></div><div><span>Tip amount</span><span>{formatAmount(totals?.tip)} {quote}</span></div><div className="tip-grand-total"><strong>Total with tip</strong><strong>{formatAmount(totals?.total)} {quote}</strong></div></div>
        </section>
      </Card><footer><span>Rates are for reference and may not reflect the rate offered by your bank.</span>{buildInfo && <span className="build-info">Tiptabs v{buildInfo.version} · {buildInfo.commit}</span>}</footer>
    </main></ConfigProvider>;
}
createRoot(document.getElementById('root')).render(<App/>);
