import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  URGENCY_LABELS,
  type AssistantMessage,
  type AssistantRequestDraft,
  type UserRole,
} from '../types/khidmat';
import { BrandIcon } from './BrandLogo';

interface KnownOrgRef {
  name: string;
  district: string;
  verified: boolean;
}

interface WelfareAssistantProps {
  role: UserRole;
  knownOrgs?: KnownOrgRef[];
  onSubmitDraft?: (draft: AssistantRequestDraft) => Promise<void>;
}

type LangMode = 'auto' | 'en' | 'roman_ur' | 'ur';

const QUICK_PROMPTS: { label: string; text: string; lang: LangMode }[] = [
  {
    label: 'Ration draft (EN)',
    text: 'I live in Korangi Sector 32, family of 6. We need monthly ration support urgently.',
    lang: 'en',
  },
  {
    label: 'Roman Urdu education',
    text: 'Mujhe Korangi mein bachon ki taleem ke liye madad chahiye.',
    lang: 'roman_ur',
  },
  {
    label: 'Roman Urdu medical',
    text: 'Mujhe apne ilaqa Lyari mein dawai ki madad ke liye darkhwast banani hai, ghar mein 4 afraad hain.',
    lang: 'roman_ur',
  },
  {
    label: 'اردو رہنمائی',
    text: 'تعلیمی امداد اور کتابوں کے لیے درخواست جمع کرنے کا طریقہ کیا ہے؟',
    lang: 'ur',
  },
];

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function containsUrduScript(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export function WelfareAssistant({ role, knownOrgs = [], onSubmitDraft }: WelfareAssistantProps) {
  const [language, setLanguage] = useState<LangMode>('auto');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [submittingDraftId, setSubmittingDraftId] = useState<string | null>(null);
  const [submittedDraftIds, setSubmittedDraftIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'Assalam-o-Alaikum. I am the Khidmat AI Welfare Assistant for Karachi. Ask about food rations, medical aid, education, shelter, financial assistance, or emergency relief in English, Roman Urdu, or اردو. You can also use voice input where supported, and I can prepare a request draft for you to review and confirm before submitting.',
      timestamp: 'Ready',
    },
  ]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice input is not supported in this browser. Please type your message instead.');
      return;
    }
    setError(null);
    const recognition = new Ctor();
    recognition.lang = language === 'ur' || language === 'roman_ur' ? 'ur-PK' : 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
      }
    };
    recognition.onerror = (ev) => {
      setListening(false);
      if (ev.error === 'not-allowed') {
        setError('Microphone permission denied. Please allow access or type your message.');
      } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        setError('Could not capture voice input. Please try again or type your message.');
      }
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setError('Unable to start microphone right now. Please type your message.');
    }
  };

  const sendMessage = async (textToSend: string, overrideLang?: LangMode) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    setError(null);
    const activeLang = overrideLang ?? language;
    const userMsg: AssistantMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isUrdu: containsUrduScript(trimmed),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          language: activeLang,
          role,
          includeDraft: Boolean(onSubmitDraft),
          knownOrgs: knownOrgs.slice(0, 20),
          history: nextMessages.slice(-6).map((m) => ({
            sender: m.sender,
            text: m.text,
          })),
        }),
      });

      const data = (await response.json()) as {
        reply?: string;
        error?: string;
        requestDraft?: AssistantRequestDraft | null;
      };
      if (!response.ok || !data.reply) {
        throw new Error(data.error || 'Could not retrieve a response from the assistant.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'assistant',
          text: data.reply!,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isUrdu: containsUrduScript(data.reply!),
          requestDraft: data.requestDraft || undefined,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the AI Welfare Assistant right now. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmDraft = async (messageId: string, draft: AssistantRequestDraft) => {
    if (!onSubmitDraft || submittedDraftIds[messageId]) return;
    setError(null);
    setSubmittingDraftId(messageId);
    try {
      await onSubmitDraft(draft);
      setSubmittedDraftIds((prev) => ({ ...prev, [messageId]: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit the drafted request.');
    } finally {
      setSubmittingDraftId(null);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div className="glass-panel rounded-2xl flex flex-col h-[calc(100vh-12rem)] min-h-[520px] max-h-[760px] overflow-hidden animate-fade-up">
      <div className="px-4 sm:px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-[#0B1B30]/65">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#12B8A6]/20 to-[#42D9E8]/10 border border-[#42D9E8]/25 flex items-center justify-center shrink-0">
            <BrandIcon variant="light" className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">AI Welfare Assistant</h2>
            <p className="text-xs text-slate-400">English · Roman Urdu · اردو</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#081426]/80 border border-white/10 rounded-xl">
          {(
            [
              { id: 'auto', label: 'Auto' },
              { id: 'en', label: 'English' },
              { id: 'roman_ur', label: 'Roman Urdu' },
              { id: 'ur', label: 'اردو' },
            ] as { id: LangMode; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLanguage(opt.id)}
              className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                language === opt.id
                  ? 'bg-[#10243D] text-[#42D9E8] border border-[#42D9E8]/30'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto khidmat-scroll px-4 sm:px-6 py-5 space-y-4 bg-[#081426]/45">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              dir={msg.isUrdu ? 'rtl' : 'ltr'}
              className={`max-w-[92%] sm:max-w-[84%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line break-words ${
                msg.sender === 'user'
                  ? 'bg-gradient-to-br from-[#12B8A6] to-[#0E9486] text-[#081426] font-medium'
                  : 'bg-[#10243D]/85 border border-white/[0.09] text-slate-100'
              } ${msg.isUrdu ? 'font-urdu text-right' : ''}`}
            >
              <p>{msg.text}</p>
              <p
                className={`mt-1.5 text-[11px] font-mono ${
                  msg.sender === 'user' ? 'text-[#081426]/70' : 'text-slate-400'
                }`}
                dir="ltr"
              >
                {msg.sender === 'user' ? 'You' : 'Khidmat Assistant'} · {msg.timestamp}
              </p>
            </div>

            {msg.requestDraft && onSubmitDraft && (
              <div className="mt-2 w-full max-w-[92%] sm:max-w-[84%] rounded-2xl p-4 bg-[#0B1B30] border border-[#12B8A6]/35">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#42D9E8]">
                    <ClipboardCheck className="w-4 h-4" />
                    <span>Structured Request Draft (Review Before Submitting)</span>
                  </div>
                  {submittedDraftIds[msg.id] && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Submitted
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300">
                  <div>
                    <span className="text-slate-400">Category:</span>{' '}
                    <span className="text-[#F8FAFC] font-medium">
                      {CATEGORY_LABELS[msg.requestDraft.category]}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">District:</span>{' '}
                    <span className="text-[#F8FAFC] font-medium">
                      {msg.requestDraft.district}
                      {msg.requestDraft.area ? ` (${msg.requestDraft.area})` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Household:</span>{' '}
                    <span className="text-[#F8FAFC] font-medium">
                      {msg.requestDraft.householdSize} member(s)
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Urgency:</span>{' '}
                    <span className="text-[#F8FAFC] font-medium">
                      {URGENCY_LABELS[msg.requestDraft.urgency]}
                    </span>
                  </div>
                </div>

                <p className="text-xs font-semibold text-[#F8FAFC] mt-2.5">
                  {msg.requestDraft.title}
                </p>
                <p className="text-xs text-slate-300 mt-1 break-words">
                  {msg.requestDraft.description}
                </p>

                {msg.requestDraft.missingFields.length > 0 && (
                  <div className="mt-2.5 p-2.5 rounded-lg bg-amber-500/10 border border-amber-400/25 flex items-start gap-2 text-[11px] text-amber-200">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      Missing details recommended before submitting:{' '}
                      {msg.requestDraft.missingFields.join(', ')}.
                    </span>
                  </div>
                )}

                {!submittedDraftIds[msg.id] && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={submittingDraftId === msg.id}
                      onClick={() => void handleConfirmDraft(msg.id, msg.requestDraft!)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-lg hover:brightness-110 cursor-pointer disabled:opacity-60"
                    >
                      {submittingDraftId === msg.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      {submittingDraftId === msg.id
                        ? 'Submitting...'
                        : 'Confirm & Submit Draft'}
                    </button>
                    <span className="text-[11px] text-slate-400">
                      Never auto-submitted without your confirmation.
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-[#10243D]/80 border border-white/[0.09] rounded-2xl px-4 py-3 text-sm text-slate-300 inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#42D9E8]" />
              Preparing response...
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3.5 text-sm text-amber-200 bg-amber-500/12 border border-amber-400/30 rounded-xl"
          >
            {error}
          </div>
        )}
      </div>

      <div className="px-4 sm:px-6 py-2.5 border-t border-white/[0.06] bg-[#0B1B30]/55 flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp.label}
            type="button"
            disabled={loading}
            onClick={() => {
              setLanguage(qp.lang);
              void sendMessage(qp.text, qp.lang);
            }}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {qp.label}
          </button>
        ))}
      </div>

      <form
        onSubmit={handleSubmit}
        className="px-4 sm:px-6 py-4 border-t border-white/[0.08] bg-[#0B1B30]/75"
      >
        <div className="flex items-center gap-2.5 sm:gap-3">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              language === 'ur'
                ? 'اپنا سوال یہاں لکھیں...'
                : language === 'roman_ur'
                  ? 'Apna sawal yahan likhein...'
                  : 'Ask about assistance, matching, or Karachi districts...'
            }
            dir={language === 'ur' ? 'rtl' : 'ltr'}
            maxLength={1200}
            className="flex-1 min-w-0 px-3.5 sm:px-4 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 bg-[#081426]/85 border border-white/12 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#42D9E8]/40 focus:border-[#42D9E8]/60"
          />
          <button
            type="button"
            disabled={loading}
            onClick={toggleVoiceInput}
            title={
              !voiceSupported
                ? 'Voice input is not supported in this browser'
                : listening
                  ? 'Stop voice input'
                  : 'Speak your message'
            }
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            className={`inline-flex items-center justify-center p-2.5 rounded-xl border transition-all cursor-pointer disabled:opacity-50 shrink-0 ${
              listening
                ? 'bg-rose-500/20 border-rose-400/40 text-rose-200 animate-pulse'
                : voiceSupported
                  ? 'bg-white/[0.06] border-white/12 text-[#42D9E8] hover:bg-white/[0.12]'
                  : 'bg-white/[0.03] border-white/10 text-slate-500'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2.5 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-[#12B8A6] shrink-0" />
          Privacy note: do not share CNIC numbers, bank details, or home addresses in chat.
        </p>
      </form>
    </div>
  );
}
