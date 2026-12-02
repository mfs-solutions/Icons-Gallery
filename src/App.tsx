/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import JSZip from 'jszip';
import { ChevronDown, CircleHelp, CreditCard, Download, LoaderCircle, LogOut, ReceiptText, Sparkles, UserRound } from 'lucide-react';
import { parseExportOptions, pickOption, type ExportBackground, type ExportFormat, type ExportOption } from './exportOptions';
import AuthFlow from './AuthFlow';
import AccountPages from './AccountPages';
import PlansPage from './PlansPage';
import BillingFlow from './BillingFlow';
import PaymentConfirmation from './PaymentConfirmation';
import PurchasesPage from './PurchasesPage';
import HelpPage from './HelpPage';
import LegalPages from './LegalPages';

interface IconCandidate {
  id: string;
  name: string; // original keyword
  iconName: string; // specific icon identifier
  svgData?: string;
  rawBase64?: string;
  mimeType: string;
  style: string;
  provider: string;
  status: 'success' | 'error';
  error?: string;
  processedUrl?: string;
  selected: boolean;
}

interface KeywordGroup {
  keyword: string;
  style: string;
  icons: IconCandidate[];
  visibleCount: number;
  status: 'searching' | 'success' | 'error';
  error?: string;
}

const SHOWCASE_ICONS = [
  { name: 'Analytics Core', style: 'Colourful Flat', bg: 'bg-zinc-50', symbol: '📊' },
  { name: 'Secure Vault', style: '3D Illustrations', bg: 'bg-zinc-50', symbol: '🛡️' },
  { name: 'Cloud Sync', style: 'Filled / Solid', bg: 'bg-zinc-50', symbol: '☁️' },
  { name: 'Metrics Hub', style: 'Colourful Flat', bg: 'bg-zinc-50', symbol: '📈' },
  { name: 'System Core', style: 'Animated', bg: 'bg-zinc-50', symbol: '⚙️' },
  { name: 'Access Node', style: 'Brand Logos', bg: 'bg-zinc-50', symbol: '👤' },
];

type View = 'home' | 'generator' | 'profile' | 'delete-account' | 'plans' | 'purchases' | 'help' | 'privacy-policy' | 'terms-and-conditions' | 'refund-policy' | 'billing' | 'review' | 'payment-return' | 'payment-confirmation' | 'login' | 'signup' | 'forgot-password' | 'verify-email' | 'new-password';

const VIEW_PATHS: Record<View, string> = {
  home: '/',
  generator: '/generateicons',
  profile: '/profile',
  'delete-account': '/delete-account',
  plans: '/plans',
  purchases: '/purchases',
  help: '/help',
  'privacy-policy': '/privacy-policy',
  'terms-and-conditions': '/terms-and-conditions',
  'refund-policy': '/refund-policy',
  billing: '/billing',
  review: '/review',
  'payment-return': '/payment/return',
  'payment-confirmation': '/payment/confirmation',
  login: '/login',
  signup: '/signup',
  'forgot-password': '/resetpassword',
  'verify-email': '/verify-email',
  'new-password': '/new-password',
};

function viewFromPath(pathname: string): View {
  if (/^\/GENERATEICON\/\d{12}\/?$/.test(pathname)) return 'generator';
  if (pathname === '/forgot-password' || pathname === '/forgot-password/') return 'forgot-password';
  return (Object.entries(VIEW_PATHS).find(([, path]) => path === pathname.replace(/\/$/, '') || path === pathname)?.[0] as View | undefined) ?? 'home';
}

export default function App() {
  const [currentView, setView] = useState<View>(() => viewFromPath(window.location.pathname));
  const [billingPlan, setBillingPlan] = useState(() => new URLSearchParams(window.location.search).get('plan'));
  const [accountId, setAccountId] = useState<string | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const accountMenuRef = React.useRef<HTMLDivElement>(null);
  const signOutDialogRef = React.useRef<HTMLDialogElement>(null);
  const sessionVersion = React.useRef(0);
  const setCurrentView = (view: View, verifiedAccountId?: string) => {
    const generatorAccountId = verifiedAccountId ?? accountId;
    const path = view === 'generator' && generatorAccountId ? `/GENERATEICON/${generatorAccountId}` : VIEW_PATHS[view];
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
    setView(view);
    window.scrollTo(0, 0);
  };
  const setBillingView = (view: 'billing' | 'review', plan: 'gold' | 'platinum') => {
    const path = `${VIEW_PATHS[view]}?plan=${plan}`;
    if (`${window.location.pathname}${window.location.search}` !== path) window.history.pushState(null, '', path);
    setBillingPlan(plan);
    setView(view);
    window.scrollTo(0, 0);
  };
  React.useEffect(() => {
    const controller = new AbortController();
    const version = sessionVersion.current;
    fetch('/api/auth/session', { credentials: 'same-origin', signal: controller.signal })
      .then(async response => response.ok ? response.json() : null)
      .then(result => { if (version === sessionVersion.current && /^\d{12}$/.test(result?.accountId)) setAccountId(result.accountId); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
      if (!response.ok) throw new Error('Unable to sign out. Please try again.');
      sessionVersion.current++;
      setAccountId(null);
      signOutDialogRef.current?.close();
      window.history.pushState(null, '', '/generateicons');
      setView('generator');
    } catch {
      setSignOutError('Unable to sign out. Please try again.');
    } finally { setSigningOut(false); }
  };
  const [inputNames, setInputNames] = useState<string>('Home');
  const [selectedStyle, setSelectedStyle] = useState<string>('Colourful Flat Product Illustrations');
  const [dimension, setDimension] = useState<number>(512);
  const [background, setBackground] = useState<ExportBackground>('transparent');
  const [format, setFormat] = useState<ExportFormat>('png');
  
  const [keywordGroups, setKeywordGroups] = useState<KeywordGroup[]>([]);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [isReprocessing, setIsReprocessing] = useState(false);
  const [processingError, setProcessingError] = useState('');
  const [exportOptions, setExportOptions] = useState<ExportOption[]>([]);
  const [optionsError, setOptionsError] = useState('');
  const [optionsAttempt, setOptionsAttempt] = useState(0);

  React.useEffect(() => {
    const handlePopState = () => { setView(viewFromPath(window.location.pathname)); setBillingPlan(new URLSearchParams(window.location.search).get('plan')); };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  React.useEffect(() => {
    if (!accountMenuOpen) return;
    const closeOutside = (event: MouseEvent) => {
      if (!accountMenuRef.current?.contains(event.target as Node)) setAccountMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [accountMenuOpen]);

  React.useEffect(() => {
    const controller = new AbortController();
    setOptionsError('');
    fetch('/api/export-options', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Unable to load export options.');
        return parseExportOptions((await response.json()).options);
      })
      .then(options => {
        const style = options.some(option => option.art_style === selectedStyle) ? selectedStyle : options[0].art_style;
        const option = pickOption(options, style, format, dimension, background);
        if (!option) throw new Error('No export options are configured for this style.');
        setSelectedStyle(style);
        setFormat(option.format);
        if (option.resolution) setDimension(option.resolution);
        if (option.background !== 'original') setBackground(option.background);
        setExportOptions(options);
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          console.error('Failed to load export options:', error);
          setOptionsError('Unable to load export options. Please retry.');
        }
      });
    return () => controller.abort();
  }, [optionsAttempt]);

  const processAsset = (
    source: { svg?: string; base64?: string; mime?: string; type: 'svg' | 'raster' },
    dim: number,
    bg: string,
    fmt: string
  ): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (source.type === 'svg' && source.svg && fmt === 'svg') {
        const blob = new Blob([source.svg], { type: 'image/svg+xml' });
        resolve(URL.createObjectURL(blob));
        return;
      }

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = dim;
        canvas.height = dim;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not get canvas context'));
          return;
        }

        if (bg === 'white') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, dim, dim);
        } else if (bg === 'black') {
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, dim, dim);
        } else {
          ctx.clearRect(0, 0, dim, dim);
        }

        const padding = dim * 0.08;
        const targetSize = dim - (padding * 2);
        
        let w = img.width || 512;
        let h = img.height || 512;
        let scale = Math.min(targetSize / w, targetSize / h);
        let drawW = w * scale;
        let drawH = h * scale;
        let drawX = (dim - drawW) / 2;
        let drawY = (dim - drawH) / 2;

        ctx.drawImage(img, drawX, drawY, drawW, drawH);

        let mimeTypeExport = 'image/png';
        if (fmt === 'webp') mimeTypeExport = 'image/webp';
        if (fmt === 'jpeg') {
          if (bg === 'transparent') {
            const canvasJpg = document.createElement('canvas');
            canvasJpg.width = dim;
            canvasJpg.height = dim;
            const jCtx = canvasJpg.getContext('2d');
            if (jCtx) {
              jCtx.fillStyle = '#FFFFFF';
              jCtx.fillRect(0, 0, dim, dim);
              jCtx.drawImage(canvas, 0, 0);
              resolve(canvasJpg.toDataURL('image/jpeg', 0.95));
              return;
            }
          }
          mimeTypeExport = 'image/jpeg';
        }

        resolve(canvas.toDataURL(mimeTypeExport, 0.95));
      };
      img.onerror = (err) => reject(err);

      if (source.type === 'svg' && source.svg) {
        const svgBlob = new Blob([source.svg], { type: 'image/svg+xml;charset=utf-8' });
        img.src = URL.createObjectURL(svgBlob);
      } else if (source.base64 && source.mime) {
        img.src = `data:${source.mime};base64,${source.base64}`;
      } else {
        reject(new Error('Invalid source data'));
      }
    });
  };

  // Normal Library-based Generation (NEVER calls AI)
  const handleGenerateLibraries = async () => {
    const rawList = inputNames
      .split(/[\n,]+/)
      .map(s => s.trim())
      .filter(Boolean);

    const uniqueKeywords = Array.from(new Set(rawList));

    if (uniqueKeywords.length === 0) {
      alert('Please enter at least one keyword.');
      return;
    }

    if (uniqueKeywords.length > 25) {
      alert('Maximum limit is 25 unique keywords.');
      return;
    }

    setIsGenerating(true);
    
    const initialGroups: KeywordGroup[] = uniqueKeywords.map(kw => ({
      keyword: kw,
      style: selectedStyle,
      icons: [],
      visibleCount: 10,
      status: 'searching'
    }));
    setKeywordGroups(initialGroups);

    for (let i = 0; i < uniqueKeywords.length; i++) {
      const kw = uniqueKeywords[i];
      setProgressText(`Searching libraries for keyword ${i + 1} of ${uniqueKeywords.length}: "${kw}"...`);

      if (i > 0) {
        await new Promise(r => setTimeout(r, 800));
      }

      try {
        const res = await fetch('/api/search-libraries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: kw, artStyle: selectedStyle })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Library search failed.');
        }

        let iconCandidates: IconCandidate[] = [];

        if (res.ok && data.success && data.found && data.results) {
          for (const resItem of data.results) {
            const processedUrl = await processAsset(
              { type: 'svg', svg: resItem.svg },
              dimension,
              background,
              format
            );
            iconCandidates.push({
              id: `${kw}-${resItem.id}-${Date.now()}`,
              name: kw,
              iconName: resItem.iconName,
              svgData: resItem.svg,
              mimeType: format === 'svg' ? 'image/svg+xml' : 'image/png',
              style: selectedStyle,
              provider: resItem.provider,
              status: 'success',
              processedUrl,
              selected: false
            });
          }
        }

        setKeywordGroups(prev => prev.map(g => {
          if (g.keyword === kw) {
            return {
              ...g,
              icons: iconCandidates,
              status: iconCandidates.length > 0 ? 'success' : 'error',
              error: iconCandidates.length === 0 ? `No exact ${selectedStyle} library icon found for this keyword.` : undefined
            };
          }
          return g;
        }));

      } catch (err: any) {
        setKeywordGroups(prev => prev.map(g => {
          if (g.keyword === kw) {
            return {
              ...g,
              status: 'error',
              error: err.message || 'Library search failed'
            };
          }
          return g;
        }));
      }
    }

    setIsGenerating(false);
    setProgressText('');
  };

  // Explicit Google AI Generation (ONLY triggered by "Generate Using AI" button)
  const handleGenerateAI = async () => {
    const kw = inputNames.trim();
    if (!kw || /[,\r\n]/.test(kw)) {
      alert('Enter exactly one icon name for AI generation.');
      return;
    }

    setIsGenerating(true);
    const initialGroups: KeywordGroup[] = [{
      keyword: kw,
      style: selectedStyle,
      icons: [],
      visibleCount: 10,
      status: 'searching'
    }];
    setKeywordGroups(initialGroups);
    setProgressText(`Generating AI artwork: "${kw}"...`);

      try {
        const res = await fetch('/api/generate-ai-icon', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: kw, style: selectedStyle })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'AI generation failed.');
        }

        let iconCandidates: IconCandidate[] = [];

        if (data.success) {
          const processedUrl = await processAsset(
            { type: 'raster', base64: data.base64, mime: data.mimeType },
            dimension,
            background,
            format
          );
          iconCandidates.push({
            id: `${kw}-ai-${Date.now()}`,
            name: kw,
            iconName: `${kw} (AI Art)`,
            rawBase64: data.base64,
            mimeType: data.mimeType,
            style: selectedStyle,
            provider: 'gemini',
            status: 'success',
            processedUrl,
            selected: false
          });
        }

        setKeywordGroups(prev => prev.map(g => {
          if (g.keyword === kw) {
            return {
              ...g,
              icons: iconCandidates,
              status: iconCandidates.length > 0 ? 'success' : 'error',
              error: iconCandidates.length === 0 ? 'AI generation failed.' : undefined
            };
          }
          return g;
        }));

      } catch (err: any) {
        setKeywordGroups(prev => prev.map(g => {
          if (g.keyword === kw) {
            return {
              ...g,
              status: 'error',
              error: err.message || 'AI generation failed'
            };
          }
          return g;
        }));
      }
    setIsGenerating(false);
    setProgressText('');
  };

  React.useEffect(() => {
    const icons = keywordGroups.flatMap(group => group.icons).filter(icon => icon.status === 'success');
    if (icons.length === 0) {
      setIsReprocessing(false);
      setProcessingError('');
      return;
    }

    let cancelled = false;
    setIsReprocessing(true);
    setProcessingError('');
    const recompute = async () => {
      const updates = new Map<string, string | undefined>();
      let failed = false;
      for (const icon of icons) {
        try {
          if (icon.svgData) {
            updates.set(icon.id, await processAsset({ type: 'svg', svg: icon.svgData }, dimension, background, format));
          } else if (icon.rawBase64) {
            updates.set(icon.id, await processAsset({ type: 'raster', base64: icon.rawBase64, mime: icon.mimeType }, dimension, background, format));
          } else {
            throw new Error('Missing source image');
          }
        } catch (error) {
          console.error('Recompute error:', error);
          updates.set(icon.id, undefined);
          failed = true;
        }
        if (cancelled) return;
      }
      if (cancelled) return;
      setKeywordGroups(prev => prev.map(group => ({
        ...group,
        icons: group.icons.map(icon => updates.has(icon.id) ? { ...icon, processedUrl: updates.get(icon.id) } : icon),
      })));
      if (failed) setProcessingError('Some icons could not be updated for the selected export settings.');
      setIsReprocessing(false);
    };
    void recompute();
    return () => { cancelled = true; };
  }, [dimension, background, format]);

  const toggleIconSelection = (iconId: string) => {
    setKeywordGroups(prev => prev.map(g => ({
      ...g,
      icons: g.icons.map(icon => icon.id === iconId ? { ...icon, selected: !icon.selected } : icon)
    })));
  };

  const toggleGroupSelection = (keyword: string, selectAll: boolean) => {
    setKeywordGroups(prev => prev.map(g => {
      if (g.keyword === keyword) {
        return {
          ...g,
          icons: g.icons.map(icon => ({ ...icon, selected: selectAll }))
        };
      }
      return g;
    }));
  };

  const selectAllAcrossAll = (selectAll: boolean) => {
    setKeywordGroups(prev => prev.map(g => ({
      ...g,
      icons: g.icons.map(icon => ({ ...icon, selected: selectAll }))
    })));
  };

  const handleDownloadSingle = (icon: IconCandidate) => {
    if (!icon.processedUrl) return;
    const link = document.createElement('a');
    link.href = icon.processedUrl;
    const cleanName = icon.iconName.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const ext = format === 'svg' ? 'svg' : format;
    link.download = format === 'svg' ? `${cleanName}.svg` : `${cleanName}_${dimension}x${dimension}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadSelectedZip = async () => {
    const zip = new JSZip();
    let selectedCount = 0;

    keywordGroups.forEach(g => {
      const groupFolder = zip.folder(g.keyword.toLowerCase().replace(/[^a-z0-9]/g, '_'));
      g.icons.forEach(icon => {
        if (icon.selected && icon.status === 'success' && icon.processedUrl) {
          selectedCount++;
          const cleanName = icon.iconName.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'icon';
          const ext = format === 'svg' ? 'svg' : format;
          if (icon.provider !== 'gemini' && icon.svgData && format === 'svg') {
            groupFolder?.file(`${cleanName}.${ext}`, icon.svgData);
          } else {
            const base64Data = icon.processedUrl.split(',')[1];
            if (base64Data) {
              groupFolder?.file(`${cleanName}_${dimension}x${dimension}.${ext}`, base64Data, { base64: true });
            }
          }
        }
      });
    });

    if (selectedCount === 0) {
      alert('Please select at least one icon to download.');
      return;
    }

    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const link = document.createElement('a');
    link.href = url;
    link.download = format === 'svg' ? 'selected_icons_export.svg.zip' : `selected_icons_export_${dimension}x${dimension}.${format}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadAllZip = async () => {
    const zip = new JSZip();
    let successCount = 0;

    keywordGroups.forEach(g => {
      const groupFolder = zip.folder(g.keyword.toLowerCase().replace(/[^a-z0-9]/g, '_'));
      g.icons.forEach(icon => {
        if (icon.status === 'success' && icon.processedUrl) {
          successCount++;
          const cleanName = icon.iconName.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'icon';
          const ext = format === 'svg' ? 'svg' : format;
          if (icon.provider !== 'gemini' && icon.svgData && format === 'svg') {
            groupFolder?.file(`${cleanName}.${ext}`, icon.svgData);
          } else {
            const base64Data = icon.processedUrl.split(',')[1];
            if (base64Data) {
              groupFolder?.file(`${cleanName}_${dimension}x${dimension}.${ext}`, base64Data, { base64: true });
            }
          }
        }
      });
    });

    if (successCount === 0) {
      alert('No successful icons available for download.');
      return;
    }

    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const link = document.createElement('a');
    link.href = url;
    link.download = format === 'svg' ? 'all_icons_export.svg.zip' : `all_icons_export_${dimension}x${dimension}.${format}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const rawKeywordsList = inputNames
    .split(/[\n,]+/)
    .map(s => s.trim())
    .filter(Boolean);
  const uniqueKeywordCount = Array.from(new Set(rawKeywordsList)).length;

  const totalSelectedCount = keywordGroups.reduce((acc, g) => acc + g.icons.filter(i => i.selected).length, 0);
  const hasRasterResults = keywordGroups.some(g => g.icons.some(icon => Boolean(icon.rawBase64)));
  const styles = [...new Set(exportOptions.map(option => option.art_style))];
  const styleOptions = exportOptions.filter(option => option.art_style === selectedStyle);
  const formats = [...new Set(styleOptions.map(option => option.format))].filter(value => !hasRasterResults || value !== 'svg');
  const currentOptions = styleOptions.filter(option => option.format === format);
  const resolutions = [...new Set(currentOptions.map(option => option.resolution))].sort((a, b) => a - b);
  const backgrounds = [...new Set(currentOptions.filter(option => option.resolution === (format === 'svg' ? 0 : dimension)).map(option => option.background))];
  const applyOption = (option: ExportOption) => {
    setFormat(option.format);
    if (option.resolution) setDimension(option.resolution);
    if (option.background !== 'original') setBackground(option.background);
  };

  return (
    <div className="min-h-screen bg-white text-zinc-900 flex flex-col font-sans selection:bg-blue-900 selection:text-white box-border">
      
      {/* Dark Blue Header */}
      <header className="bg-blue-950 text-white px-4 sm:px-8 py-3 flex items-center justify-between gap-3 shadow-sm sticky top-0 z-50">
        <div 
          className="flex items-center gap-3 cursor-pointer"
          onClick={() => setCurrentView('home')}
        >
          <img src="/logo.png" alt="Codewix logo" className="w-8 h-8 object-contain" />
          <div>
            <h1 className="font-semibold text-sm tracking-tight text-white leading-tight">Codewix</h1>
            <p className="text-[10px] text-blue-200 opacity-90 leading-tight">Professional Icon Studio</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          {currentView !== 'generator' && <button
            onClick={() => setCurrentView('generator')}
            className="px-4 py-2 rounded-xl bg-white hover:bg-blue-50 text-blue-950 font-semibold text-xs tracking-wide transition-all shadow-sm"
          >
            Generate Icons
          </button>}
          {accountId ? (
            <div className="relative" ref={accountMenuRef}>
              <button type="button" aria-expanded={accountMenuOpen} aria-haspopup="true" onClick={() => setAccountMenuOpen(open => !open)} className="px-3 py-2 rounded-md border border-blue-400 text-white hover:bg-blue-900 font-semibold text-xs transition-colors flex items-center gap-2">
                <UserRound className="w-4 h-4" aria-hidden="true" /> My Account <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              {accountMenuOpen && <div className="absolute right-0 mt-2 w-56 rounded-md border border-zinc-200 bg-white p-1 text-zinc-800 shadow-lg z-50">
                <button type="button" onClick={() => { setAccountMenuOpen(false); setCurrentView('profile'); }} className="flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-sm hover:bg-zinc-100"><UserRound className="w-4 h-4" aria-hidden="true" /> My profile</button>
                <button type="button" onClick={() => { setAccountMenuOpen(false); setCurrentView('plans'); }} className="flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-sm hover:bg-zinc-100"><CreditCard className="w-4 h-4" aria-hidden="true" /> Plans &amp; Payments</button>
                <button type="button" onClick={() => { setAccountMenuOpen(false); setCurrentView('purchases'); }} className="flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-sm hover:bg-zinc-100"><ReceiptText className="w-4 h-4" aria-hidden="true" /> Purchases</button>
                <button type="button" onClick={() => { setAccountMenuOpen(false); setCurrentView('help'); }} className="flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-sm hover:bg-zinc-100"><CircleHelp className="w-4 h-4" aria-hidden="true" /> Help</button>
                <div className="my-1 border-t border-zinc-100" />
                <button type="button" onClick={() => { setAccountMenuOpen(false); setSignOutError(''); signOutDialogRef.current?.showModal(); }} className="flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-sm hover:bg-zinc-100"><LogOut className="w-4 h-4" aria-hidden="true" /> Logout</button>
              </div>}
            </div>
          ) : currentView === 'generator' && (
            <a href="/login" onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); setCurrentView('login'); } }} className="px-4 py-2 rounded-md border border-blue-400 text-white hover:bg-blue-900 font-semibold text-xs transition-colors">
              Sign In
            </a>
          )}
        </div>
      </header>

      <dialog ref={signOutDialogRef} aria-labelledby="sign-out-title" onCancel={event => { if (signingOut) event.preventDefault(); }} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-zinc-200 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/50">
        <div className="p-6">
          <h2 id="sign-out-title" className="text-lg font-bold">Sign out?</h2>
          <p className="mt-3 text-sm text-zinc-600">Are you sure you want to sign out of your account?</p>
          {signOutError && <p role="alert" className="mt-4 text-sm text-red-700">{signOutError}</p>}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" disabled={signingOut} onClick={() => signOutDialogRef.current?.close()} className="min-h-10 rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50">Cancel</button>
            <button type="button" disabled={signingOut} onClick={() => void signOut()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-50">{signingOut && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}{signingOut ? 'Signing out...' : 'Sign out'}</button>
          </div>
        </div>
      </dialog>

      {/* Conditional View: Home vs Generator */}
      {currentView === 'home' ? (
        <div className="flex-1 flex flex-col">
          {/* Hero Banner */}
          <section className="relative overflow-hidden bg-gradient-to-b from-blue-950/5 via-white to-white py-20 lg:py-28 px-6 text-center border-b border-zinc-100">
            <div className="max-w-5xl mx-auto space-y-6 relative z-10">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-blue-950 text-white text-[11px] font-semibold tracking-wider uppercase mb-2 shadow-sm">
                Multi-Library Art Style Router & AI Suite
              </div>
              <h2 className="text-4xl sm:text-6xl font-black tracking-tight text-zinc-950 max-w-4xl mx-auto leading-tight">
                Architecting Precision Icons for Modern Digital Products
              </h2>
              <p className="text-base sm:text-lg text-zinc-600 max-w-2xl mx-auto leading-relaxed">
                Streamline your product design workflow with high-throughput batch generation across multiple libraries and explicit AI rendering.
              </p>
              <div className="pt-4 flex flex-wrap items-center justify-center gap-4">
                <button
                  onClick={() => setCurrentView('generator')}
                  className="px-8 py-3.5 rounded-xl bg-blue-950 hover:bg-blue-900 text-white font-bold text-sm tracking-wide shadow-md transition-all"
                >
                  Launch Icon Generator
                </button>
                <a
                  href="#features"
                  className="px-8 py-3.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-semibold text-sm tracking-wide transition-all border border-zinc-200/80"
                >
                  Explore Capabilities
                </a>
              </div>
            </div>
          </section>

          {/* Features Section */}
          <section id="features" className="max-w-7xl mx-auto px-6 py-20 w-full">
            <div className="text-center max-w-3xl mx-auto mb-16 space-y-3">
              <span className="text-xs font-bold uppercase tracking-widest text-blue-950">Multi-Library Router</span>
              <h3 className="text-3xl sm:text-4xl font-extrabold text-zinc-950 tracking-tight">
                Engineered for High-Performance Design Systems
              </h3>
              <p className="text-sm text-zinc-600">
                Route queries across specialized art styles and trigger explicit AI generation when needed.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="bg-white border border-zinc-200 rounded-2xl p-8 space-y-4 shadow-sm hover:border-blue-950/30 transition-all">
                <div className="w-12 h-12 rounded-xl bg-blue-950 text-white font-bold flex items-center justify-center text-sm shadow-sm">01</div>
                <h4 className="text-lg font-bold text-zinc-900">Multi-Library Art Style Router</h4>
                <p className="text-sm text-zinc-600 leading-relaxed">
                  Support for Colourful Flat, Filled / Solid, 3D Illustrations, Animated, and Brand Logos via integrated library adapters.
                </p>
              </div>
              <div className="bg-white border border-zinc-200 rounded-2xl p-8 space-y-4 shadow-sm hover:border-blue-950/30 transition-all">
                <div className="w-12 h-12 rounded-xl bg-blue-950 text-white font-bold flex items-center justify-center text-sm shadow-sm">02</div>
                <h4 className="text-lg font-bold text-zinc-900">Explicit Google AI Generation</h4>
                <p className="text-sm text-zinc-600 leading-relaxed">
                  Libraries never trigger AI automatically. Use the dedicated "Generate Using AI" button for original AI asset rendering.
                </p>
              </div>
              <div className="bg-white border border-zinc-200 rounded-2xl p-8 space-y-4 shadow-sm hover:border-blue-950/30 transition-all">
                <div className="w-12 h-12 rounded-xl bg-blue-950 text-white font-bold flex items-center justify-center text-sm shadow-sm">03</div>
                <h4 className="text-lg font-bold text-zinc-900">Enterprise Format Flexibility</h4>
                <p className="text-sm text-zinc-600 leading-relaxed">
                  Configure transparent, pure white, or solid black backgrounds with instant conversion to SVG, PNG, WEBP, or JPEG formats.
                </p>
              </div>
            </div>
          </section>

          {/* Showcase Section */}
          <section className="max-w-7xl mx-auto px-6 py-16 w-full bg-zinc-50/50 border-y border-zinc-100">
            <div className="text-center mb-12">
              <span className="text-xs font-bold uppercase tracking-widest text-blue-950">Asset Gallery</span>
              <h3 className="text-2xl sm:text-3xl font-bold text-zinc-950 mt-1">Production-Ready Geometry</h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {SHOWCASE_ICONS.map((item, idx) => (
                <div key={idx} className={`${item.bg} border border-zinc-200 rounded-2xl p-6 flex flex-col items-center text-center space-y-3 shadow-sm`}>
                  <div className="text-3xl my-2">{item.symbol}</div>
                  <div className="text-xs font-bold text-zinc-800">{item.name}</div>
                  <div className="text-[10px] font-semibold text-zinc-500">{item.style}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Footer */}
          <footer className="bg-zinc-950 text-zinc-400 py-16 px-6 mt-auto border-t border-zinc-900">
            <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">
              <div className="space-y-4">
                <div className="flex items-center gap-2 font-bold text-white text-base tracking-tight">
                  <img src="/logo.png" alt="" className="w-8 h-8 object-contain" />
                  <span>Codewix</span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Professional icon generation and batch export suite designed for elite engineering and product design teams worldwide.
                </p>
              </div>
              <div className="space-y-3">
                <div className="text-xs font-bold text-white uppercase tracking-wider">Product</div>
                <ul className="space-y-2 text-xs">
                  <li className="cursor-pointer hover:text-white transition-colors" onClick={() => setCurrentView('generator')}>Icon Generator</li>
                  <li className="cursor-pointer hover:text-white transition-colors" onClick={() => setCurrentView('home')}>Capabilities</li>
                  <li className="cursor-pointer hover:text-white transition-colors" onClick={() => setCurrentView('generator')}>Batch Exporter</li>
                </ul>
              </div>
              <div className="space-y-3">
                <div className="text-xs font-bold text-white uppercase tracking-wider">About Us</div>
                <ul className="space-y-2 text-xs">
                  <li className="cursor-pointer hover:text-white transition-colors">Company Overview</li>
                  <li className="cursor-pointer hover:text-white transition-colors">Design System</li>
                  <li className="cursor-pointer hover:text-white transition-colors">Enterprise Contact</li>
                </ul>
              </div>
              <div className="space-y-3">
                <div className="text-xs font-bold text-white uppercase tracking-wider">Legal</div>
                <ul className="space-y-2 text-xs">
                  <li><a href="/privacy-policy" onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); setCurrentView('privacy-policy'); } }} className="hover:text-white transition-colors">Privacy Policy</a></li>
                  <li><a href="/terms-and-conditions" onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); setCurrentView('terms-and-conditions'); } }} className="hover:text-white transition-colors">Terms &amp; Conditions</a></li>
                  <li><a href="/refund-policy" onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); setCurrentView('refund-policy'); } }} className="hover:text-white transition-colors">Refund &amp; Cancellation Policy</a></li>
                </ul>
              </div>
            </div>
            <div className="max-w-7xl mx-auto pt-8 border-t border-zinc-900 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
              <div>Copyright © 2020-PRESENT CODEWIX. All rights reserved.</div>
              <div className="flex items-center gap-6">
                <span>Secure SSL Encrypted</span>
                <span>Global CDN Ready</span>
              </div>
            </div>
          </footer>
        </div>
      ) : currentView === 'generator' ? (
        /* Generator Workspace */
        <main className="flex-1 max-w-[1750px] w-full mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 box-border">
          
          {/* Left Side Section */}
          <div className="lg:col-span-3 flex flex-col space-y-6">
            <div className="bg-white border border-zinc-200/90 rounded-2xl p-5 shadow-sm flex flex-col justify-between space-y-5">
              
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-zinc-700">
                      ICON NAMES (UP TO 25)
                    </label>
                    <span className={`text-xs font-semibold ${uniqueKeywordCount > 25 ? 'text-red-600' : 'text-zinc-500'}`}>
                      {uniqueKeywordCount} / 25
                    </span>
                  </div>
                  <textarea
                    value={inputNames}
                    onChange={(e) => setInputNames(e.target.value)}
                    placeholder="Enter keywords separated by comma or new line..."
                    rows={4}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-3 text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-blue-950 focus:ring-1 focus:ring-blue-950 transition-all resize-none font-sans box-border"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="art-style" className="block text-[11px] font-bold uppercase tracking-wider text-zinc-700 mb-1">
                      Art Style
                    </label>
                    <select
                      id="art-style"
                      value={selectedStyle}
                      disabled={isGenerating || !exportOptions.length}
                      onChange={(e) => {
                        const style = e.target.value;
                        setSelectedStyle(style);
                        setKeywordGroups([]);
                        const option = pickOption(exportOptions, style, format, dimension, background);
                        if (option) applyOption(option);
                      }}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-2.5 py-2 text-xs text-zinc-900 focus:outline-none focus:border-blue-950 transition-all font-medium box-border"
                    >
                      {!styles.length && <option value={selectedStyle}>Loading styles...</option>}
                      {styles.map(style => (
                        <option key={style} value={style}>
                          {style}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="resolution" className="block text-[11px] font-bold uppercase tracking-wider text-zinc-700 mb-1">
                      Resolution
                    </label>
                    <select
                      id="resolution"
                      value={format === 'svg' ? 'original' : dimension}
                      disabled={isGenerating || !exportOptions.length || format === 'svg'}
                      onChange={(e) => {
                        const dimension = Number(e.target.value);
                        const option = currentOptions.find(o => o.resolution === dimension && o.background === background)
                          ?? currentOptions.find(o => o.resolution === dimension);
                        if (option) applyOption(option);
                      }}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-2.5 py-2 text-xs text-zinc-900 focus:outline-none focus:border-blue-950 transition-all font-medium box-border"
                    >
                      {format === 'svg' ? <option value="original">Original SVG size</option> : resolutions.map(value => (
                        <option key={value} value={value}>
                          {value} × {value} px
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="background" className="block text-[11px] font-bold uppercase tracking-wider text-zinc-700 mb-1">
                      Background
                    </label>
                    <select
                      id="background"
                      value={format === 'svg' ? 'original' : background}
                      disabled={isGenerating || !exportOptions.length || format === 'svg'}
                      onChange={(e) => {
                        const option = currentOptions.find(o => o.resolution === dimension && o.background === e.target.value);
                        if (option) applyOption(option);
                      }}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-2.5 py-2 text-xs text-zinc-900 focus:outline-none focus:border-blue-950 transition-all font-medium box-border"
                    >
                      {format === 'svg' ? <option value="original">Original SVG background</option> : backgrounds.map(value => (
                        <option key={value} value={value}>
                          {value === 'transparent' ? 'Transparent' : value === 'white' ? 'Solid White' : 'Solid Black'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="format" className="block text-[11px] font-bold uppercase tracking-wider text-zinc-700 mb-1">
                      Format
                    </label>
                    <select
                      id="format"
                      value={format}
                      disabled={isGenerating || !exportOptions.length}
                      onChange={(e) => {
                        const nextFormat = formats.find(value => value === e.target.value);
                        if (!nextFormat) return;
                        const option = pickOption(exportOptions, selectedStyle, nextFormat, dimension, background);
                        if (option) applyOption(option);
                      }}
                      className="w-full bg-zinc-50 border border-zinc-200 rounded-xl px-2.5 py-2 text-xs text-zinc-900 focus:outline-none focus:border-blue-950 transition-all font-medium uppercase box-border"
                    >
                      {formats.map(value => (
                        <option key={value} value={value}>
                          {value.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="text-[11px] text-zinc-600">
                    {selectedStyle === 'Animated'
                      ? 'Animated library results use SVGs containing animation.'
                      : format === 'svg'
                        ? 'SVG uses the source icon’s original size and background.'
                        : 'Transparent output cannot remove a background already in the source icon.'}
                  </p>
                  <p className="text-[11px] text-zinc-600">Changing style clears existing results. Library search requires an exact icon name.</p>
                  {hasRasterResults && (
                    <p className="text-[11px] text-zinc-600">Reset AI results to select SVG.</p>
                  )}
                  {optionsError && <p role="alert" className="text-[11px] text-red-600">{optionsError} <button type="button" className="underline" onClick={() => setOptionsAttempt(value => value + 1)}>Retry</button></p>}
                </div>
              </div>

              <div className="space-y-2 pt-2">
                {/* Normal Library Search Button */}
                <button
                  onClick={handleGenerateLibraries}
                  disabled={!exportOptions.length || isGenerating || isReprocessing || uniqueKeywordCount === 0 || uniqueKeywordCount > 25}
                  className="w-full py-3 px-4 rounded-xl bg-blue-950 hover:bg-blue-900 text-white font-semibold text-xs transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center box-border"
                >
                  {isGenerating ? (
                    <span>Searching Libraries...</span>
                  ) : (
                    <span>Send & Generate</span>
                  )}
                </button>

                {/* Explicit Google AI Generation Button */}
                <button
                  onClick={handleGenerateAI}
                  disabled={!exportOptions.length || isGenerating || isReprocessing || format === 'svg' || uniqueKeywordCount === 0 || uniqueKeywordCount > 25}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 hover:opacity-95 text-white font-semibold text-xs transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 box-border"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate Using AI</span>
                </button>
                {format === 'svg' && (
                  <p className="text-[11px] text-zinc-600">AI generation requires a raster format.</p>
                )}
                {processingError && (
                  <p role="alert" className="text-[11px] text-red-600">{processingError}</p>
                )}

                {isGenerating && progressText && (
                  <div className="mt-3 p-2.5 bg-blue-50 border border-blue-100 rounded-xl text-[11px] font-medium text-blue-900 text-center animate-pulse box-border">
                    {progressText}
                  </div>
                )}
              </div>

            </div>
          </div>

          {/* Right Side Section: Preview & Downloads (10 per row, compact 50% smaller cards) */}
          <div className="lg:col-span-9 flex flex-col space-y-4 min-w-0 box-border">
            <div className="bg-white border border-zinc-200/90 rounded-2xl p-5 shadow-sm flex-1 flex flex-col min-w-0 box-border">
              
              {/* Header & Global Bulk Actions */}
              <div className="flex flex-wrap items-center justify-between pb-3 border-b border-zinc-100 gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-800">
                    {totalSelectedCount > 0 ? `${totalSelectedCount} icons selected` : 'No icons selected'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {keywordGroups.length > 0 && (
                    <>
                      <button
                        onClick={() => selectAllAcrossAll(true)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[11px] font-semibold transition-all"
                      >
                        Select All
                      </button>
                      <button
                        onClick={() => selectAllAcrossAll(false)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[11px] font-semibold transition-all"
                      >
                        Clear Selection
                      </button>
                      <button
                        onClick={handleDownloadSelectedZip}
                        disabled={totalSelectedCount === 0 || isReprocessing || isGenerating}
                        className="px-3 py-1.5 rounded-lg bg-blue-950 hover:bg-blue-900 text-white text-[11px] font-semibold transition-all shadow-sm disabled:opacity-40"
                      >
                        Download Selected ZIP ({totalSelectedCount})
                      </button>
                      <button
                        onClick={handleDownloadAllZip}
                        disabled={isReprocessing || isGenerating}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-[11px] font-semibold transition-all disabled:opacity-40"
                      >
                        Download All
                      </button>
                      <button
                        onClick={() => setKeywordGroups([])}
                        disabled={isReprocessing || isGenerating}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[11px] font-semibold transition-all disabled:opacity-40"
                      >
                        Reset
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Keyword Groups Container (Tight spacing, 10 per row) */}
              {keywordGroups.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-12 text-center my-auto min-h-[420px]">
                  <div className="text-sm font-medium text-zinc-400">
                    No keyword groups generated yet. Enter up to 25 names for library search or one name for AI generation.
                  </div>
                </div>
              ) : (
                <div className="space-y-6 pt-3 max-h-[750px] overflow-y-auto pr-1 min-w-0 box-border">
                  {keywordGroups.map((group) => {
                    const visibleIcons = group.icons.slice(0, group.visibleCount);
                    const hasMore = group.visibleCount < group.icons.length;
                    const groupSelectedCount = group.icons.filter(i => i.selected).length;

                    return (
                      <div key={group.keyword} className="border-b border-zinc-100 pb-4 last:border-b-0 min-w-0 box-border">
                        
                        {/* Section Header */}
                        <div className="flex flex-wrap items-center justify-between mb-2 gap-2">
                          <div className="flex items-center gap-2">
                            <h3 className="text-xs font-black text-zinc-950 uppercase tracking-wider">
                              {group.keyword}
                            </h3>
                            <span className="text-[10px] font-medium text-zinc-400">
                              ({group.icons.length})
                            </span>
                            <span className="text-[10px] font-medium text-zinc-500">{group.style}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => toggleGroupSelection(group.keyword, groupSelectedCount < group.icons.length)}
                              className="text-[10px] font-semibold text-blue-950 hover:underline"
                            >
                              {groupSelectedCount === group.icons.length ? 'Deselect Section' : 'Select Section'}
                            </button>
                          </div>
                        </div>

                        {group.status === 'searching' && (
                          <div className="p-6 text-center text-xs font-medium text-blue-950 animate-pulse">
                            Processing icons for "{group.keyword}"...
                          </div>
                        )}

                        {group.status === 'error' && (
                          <div className="p-3 bg-red-50 border border-red-100 rounded-lg text-xs text-red-600 font-medium">
                            {group.error || 'Failed to retrieve icons.'}
                          </div>
                        )}

                        {group.status === 'success' && (
                          <>
                            {/* 10 columns grid per row for compact 50% smaller cards */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-10 gap-2.5 min-w-0 box-border">
                              {visibleIcons.map((icon) => (
                                <div
                                  key={icon.id}
                                  className={`bg-zinc-50/90 border rounded-lg p-2 flex flex-col justify-between transition-all hover:shadow-sm min-w-0 box-border ${icon.selected ? 'border-blue-950 bg-blue-50/40 ring-1 ring-blue-950' : 'border-zinc-200'}`}
                                >
                                  <div className="flex items-center justify-between mb-1 min-w-0">
                                    <span className="text-[9px] font-bold text-zinc-700 truncate min-w-0 flex-1" title={icon.iconName}>
                                      {icon.iconName}
                                    </span>
                                    <input
                                      type="checkbox"
                                      checked={icon.selected}
                                      onChange={() => toggleIconSelection(icon.id)}
                                      className="w-3 h-3 rounded border-zinc-300 text-blue-950 focus:ring-blue-950 cursor-pointer ml-1 flex-shrink-0"
                                    />
                                  </div>

                                  <div className={`w-full aspect-square rounded flex items-center justify-center relative overflow-hidden my-0.5 border border-zinc-200/60 box-border ${format === 'svg' || background === 'transparent' ? 'bg-[linear-gradient(45deg,#e4e4e7_25%,transparent_25%),linear-gradient(-45deg,#e4e4e7_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e4e4e7_75%),linear-gradient(-45deg,transparent_75%,#e4e4e7_75%)] bg-[size:8px_8px] bg-[position:0_0,0_4px,4px_-4px,-4px_0px] bg-white' : background === 'white' ? 'bg-white' : 'bg-black'}`}>
                                    {icon.processedUrl ? (
                                      <img
                                        src={icon.processedUrl}
                                        alt={icon.iconName}
                                        className="w-4/5 h-4/5 object-contain drop-shadow-sm"
                                      />
                                    ) : (
                                      <span className="text-[9px] text-zinc-400">...</span>
                                    )}
                                  </div>

                                  <div className="flex items-center justify-between pt-1 border-t border-zinc-200/60 mt-0.5 min-w-0">
                                    <span className="text-[9px] font-medium text-zinc-400 uppercase truncate">
                                      {format}
                                    </span>
                                    <button
                                      onClick={() => handleDownloadSingle(icon)}
                                      disabled={isReprocessing || isGenerating || !icon.processedUrl}
                                      title="Download icon"
                                      className="p-1 rounded bg-blue-950 hover:bg-blue-900 text-white transition-all shadow-sm flex-shrink-0 ml-1 disabled:opacity-40"
                                    >
                                      <Download className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>

                            {/* See More button for this section */}
                            {hasMore && (
                              <div className="mt-3 text-center">
                                <button
                                  onClick={() => setKeywordGroups(prev => prev.map(g => g.keyword === group.keyword ? { ...g, visibleCount: g.visibleCount + 10 } : g))}
                                  className="px-4 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-[11px] font-bold transition-all border border-zinc-200 shadow-sm"
                                >
                                  See More ({group.icons.length - group.visibleCount} remaining)
                                </button>
                              </div>
                            )}
                          </>
                        )}

                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

        </main>
      ) : currentView === 'profile' || currentView === 'delete-account' ? (
        <AccountPages view={currentView} navigate={setCurrentView} onDeleted={() => { sessionVersion.current++; setAccountId(null); }} />
      ) : currentView === 'plans' ? (
        <PlansPage onBack={() => setCurrentView('generator')} onSubscribe={plan => setBillingView('billing', plan)} />
      ) : currentView === 'purchases' ? (
        <PurchasesPage onBack={() => setCurrentView('generator')} onPlans={() => setCurrentView('plans')} onSignIn={() => setCurrentView('login')} />
      ) : currentView === 'help' ? (
        <HelpPage onBack={() => setCurrentView('generator')} />
      ) : currentView === 'privacy-policy' || currentView === 'terms-and-conditions' || currentView === 'refund-policy' ? (
        <LegalPages view={currentView} navigate={setCurrentView} />
      ) : currentView === 'billing' || currentView === 'review' ? (
        <BillingFlow view={currentView} plan={billingPlan} navigate={setBillingView} onPlans={() => setCurrentView('plans')} onSignIn={() => setCurrentView('login')} onPaymentReturn={() => setCurrentView('payment-return')} />
      ) : currentView === 'payment-return' || currentView === 'payment-confirmation' ? (
        <PaymentConfirmation onComplete={() => { window.history.replaceState(null, '', VIEW_PATHS['payment-confirmation']); setView('payment-confirmation'); }} onGenerator={() => setCurrentView('generator')} onPlans={() => setCurrentView('plans')} onSignIn={() => setCurrentView('login')} />
      ) : (
        <AuthFlow view={currentView} navigate={setCurrentView} onAuthenticated={verifiedAccountId => {
          sessionVersion.current++;
          setAccountId(verifiedAccountId);
          setCurrentView('generator', verifiedAccountId);
        }} />
      )}
    </div>
  );
}
