import { useMemo, useState } from 'react';
import { X, Loader2, Check, Search, Plus, ExternalLink, AlertCircle } from 'lucide-react';
import {
  DISCOVER_CATEGORIES,
  DISCOVER_FEEDS,
  PLATFORM_LABELS,
} from '../../data/discoverCatalog';
import type { CatalogFeed, CategoryId, FeedPlatform } from '../../data/discoverCatalog';
import {
  detectPlatform,
  isSubscribed,
  newsletterFeedCandidates,
  subscribedFeedKeys,
} from '../../lib/newsletterFeeds';
import type { FolderWithFeeds } from '../../types';

interface DiscoverModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddFeed: (params: { url: string; folderId?: string }) => Promise<unknown>;
  folders: FolderWithFeeds[];
  subscribedFeeds: { url: string; site_url?: string | null }[];
}

type AddState = 'idle' | 'working' | 'done' | 'error';

const PLATFORM_FILTERS: { id: FeedPlatform | 'all'; label: string }[] = [
  { id: 'all', label: 'All sources' },
  { id: 'beehiiv', label: 'beehiiv' },
  { id: 'substack', label: 'Substack' },
  { id: 'independent', label: 'Independent' },
];

function faviconFor(siteUrl: string): string | null {
  try {
    return `https://www.google.com/s2/favicons?domain=${new URL(siteUrl).hostname}&sz=32`;
  } catch {
    return null;
  }
}

export function DiscoverModal({
  isOpen,
  onClose,
  onAddFeed,
  folders,
  subscribedFeeds,
}: DiscoverModalProps) {
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  const [platform, setPlatform] = useState<FeedPlatform | 'all'>('all');
  const [query, setQuery] = useState('');
  const [folderId, setFolderId] = useState('');
  const [states, setStates] = useState<Record<string, AddState>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [urlInput, setUrlInput] = useState('');
  const [urlState, setUrlState] = useState<AddState>('idle');
  const [urlMessage, setUrlMessage] = useState<string | null>(null);

  const alreadyHave = useMemo(() => subscribedFeedKeys(subscribedFeeds), [subscribedFeeds]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return DISCOVER_FEEDS.filter(feed => {
      if (category !== 'all' && feed.category !== category) return false;
      if (platform !== 'all' && feed.platform !== platform) return false;
      if (!needle) return true;
      return (
        feed.title.toLowerCase().includes(needle) ||
        feed.description.toLowerCase().includes(needle)
      );
    });
  }, [category, platform, query]);

  // Counts sit next to each topic so empty filters are obvious before clicking.
  const countsByCategory = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const feed of DISCOVER_FEEDS) {
      if (platform !== 'all' && feed.platform !== platform) continue;
      counts.all += 1;
      counts[feed.category] = (counts[feed.category] || 0) + 1;
    }
    return counts;
  }, [platform]);

  if (!isOpen) return null;

  const subscribe = async (feed: CatalogFeed) => {
    setStates(prev => ({ ...prev, [feed.feedUrl]: 'working' }));
    setErrors(prev => {
      const next = { ...prev };
      delete next[feed.feedUrl];
      return next;
    });
    try {
      await onAddFeed({ url: feed.feedUrl, folderId: folderId || undefined });
      setStates(prev => ({ ...prev, [feed.feedUrl]: 'done' }));
    } catch (err) {
      setStates(prev => ({ ...prev, [feed.feedUrl]: 'error' }));
      setErrors(prev => ({
        ...prev,
        [feed.feedUrl]: err instanceof Error ? err.message : 'Could not subscribe',
      }));
    }
  };

  // A pasted address can be a feed, a publication's home page, or a bare
  // handle, so work through the candidates until one of them subscribes.
  const addByUrl = async () => {
    const candidates = newsletterFeedCandidates(urlInput);
    if (candidates.length === 0) {
      setUrlState('error');
      setUrlMessage('Enter a newsletter address, for example example.substack.com');
      return;
    }

    setUrlState('working');
    setUrlMessage(null);

    let lastError = 'No RSS feed found at that address';
    for (const candidate of candidates) {
      try {
        await onAddFeed({ url: candidate, folderId: folderId || undefined });
        setUrlState('done');
        setUrlMessage(`Subscribed via ${candidate}`);
        setUrlInput('');
        return;
      } catch (err) {
        lastError = err instanceof Error ? err.message : lastError;
      }
    }

    setUrlState('error');
    const guessedPlatform = detectPlatform(urlInput);
    setUrlMessage(
      guessedPlatform === 'beehiiv'
        ? `${lastError}. beehiiv newsletters only have RSS when the writer enables it — look for an RSS link on the publication's site and paste that rss.beehiiv.com address.`
        : `${lastError}. Try the publication's RSS address directly if you can find one.`
    );
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-stretch sm:items-center justify-center z-50 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="bg-white sm:rounded shadow-xl w-full sm:max-w-4xl sm:max-h-[90vh] border border-gray-300 flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-labelledby="discover-title"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-300 bg-[#f5f5f5] flex-shrink-0">
          <h2 id="discover-title" className="text-[15px] font-bold text-gray-800">
            Discover feeds
          </h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-200 rounded" aria-label="Close">
            <X className="h-4 w-4 text-gray-500" />
          </button>
        </div>

        {/* Add a newsletter by address */}
        <div className="px-4 py-3 border-b border-gray-200 flex-shrink-0">
          <label htmlFor="newsletter-url" className="block text-[13px] font-medium text-gray-700 mb-1">
            Add a newsletter
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="newsletter-url"
              type="text"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setUrlState('idle');
                setUrlMessage(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && urlState !== 'working') addByUrl();
              }}
              placeholder="example.substack.com, a beehiiv newsletter URL, or an RSS address"
              className="flex-1 px-3 py-2 border border-gray-400 rounded bg-white text-gray-900 text-[13px] focus:outline-none focus:ring-1 focus:ring-[#15c] focus:border-[#15c]"
            />
            <button
              onClick={addByUrl}
              disabled={urlState === 'working' || !urlInput.trim()}
              className="px-4 py-2 bg-[#c74a35] hover:bg-[#b5422f] text-white rounded text-[13px] font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {urlState === 'working' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Looking…
                </>
              ) : (
                'Subscribe'
              )}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-gray-500">
            Substack publications work from their web address. beehiiv ones work when the writer has
            turned RSS on.
          </p>
          {urlMessage && (
            <p
              className={`mt-2 text-[12px] flex items-start gap-1.5 ${
                urlState === 'error' ? 'text-red-600' : 'text-green-700'
              }`}
            >
              {urlState === 'error' ? (
                <AlertCircle className="h-3.5 w-3.5 mt-px flex-shrink-0" />
              ) : (
                <Check className="h-3.5 w-3.5 mt-px flex-shrink-0" />
              )}
              <span className="break-all">{urlMessage}</span>
            </p>
          )}
        </div>

        {/* Filters */}
        <div className="px-4 py-2 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center gap-2 flex-shrink-0">
          <div className="flex gap-1 overflow-x-auto">
            {PLATFORM_FILTERS.map(option => (
              <button
                key={option.id}
                onClick={() => setPlatform(option.id)}
                className={`px-2.5 py-1 text-[12px] rounded-full border whitespace-nowrap ${
                  platform === option.id
                    ? 'bg-[#fcf1de] border-[#c74a35] text-gray-800'
                    : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="relative sm:ml-auto sm:w-56">
            <Search className="h-3.5 w-3.5 text-gray-400 absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search feeds"
              className="w-full pl-7 pr-2 py-1.5 border border-gray-300 rounded bg-white text-[13px] focus:outline-none focus:ring-1 focus:ring-[#15c]"
            />
          </div>
          {folders.length > 0 && (
            <select
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="px-2 py-1.5 border border-gray-300 rounded bg-white text-[13px] text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#15c]"
              aria-label="Folder for new subscriptions"
            >
              <option value="">No folder</option>
              {folders.map(folder => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Topics */}
          <div className="hidden sm:block w-40 border-r border-gray-200 py-2 overflow-y-auto flex-shrink-0">
            <TopicButton
              label="All topics"
              count={countsByCategory.all || 0}
              active={category === 'all'}
              onClick={() => setCategory('all')}
            />
            {DISCOVER_CATEGORIES.map(topic => (
              <TopicButton
                key={topic.id}
                label={topic.label}
                count={countsByCategory[topic.id] || 0}
                active={category === topic.id}
                onClick={() => setCategory(topic.id)}
              />
            ))}
          </div>

          {/* Mobile topic chips */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="sm:hidden flex gap-1 px-3 py-2 overflow-x-auto border-b border-gray-200">
              <button
                onClick={() => setCategory('all')}
                className={`px-2.5 py-1 text-[12px] rounded-full border whitespace-nowrap ${
                  category === 'all'
                    ? 'bg-[#fcf1de] border-[#c74a35]'
                    : 'bg-white border-gray-300 text-gray-600'
                }`}
              >
                All
              </button>
              {DISCOVER_CATEGORIES.map(topic => (
                <button
                  key={topic.id}
                  onClick={() => setCategory(topic.id)}
                  className={`px-2.5 py-1 text-[12px] rounded-full border whitespace-nowrap ${
                    category === topic.id
                      ? 'bg-[#fcf1de] border-[#c74a35]'
                      : 'bg-white border-gray-300 text-gray-600'
                  }`}
                >
                  {topic.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {visible.length === 0 ? (
                <p className="text-[13px] text-gray-500 px-1 py-6 text-center">
                  Nothing here matches. Try another topic, or paste the newsletter's address above.
                </p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                  {visible.map(feed => (
                    <FeedCard
                      key={feed.feedUrl}
                      feed={feed}
                      state={states[feed.feedUrl] || 'idle'}
                      error={errors[feed.feedUrl]}
                      alreadySubscribed={isSubscribed(feed, alreadyHave)}
                      onSubscribe={() => subscribe(feed)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TopicButton({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-1 px-3 py-1.5 text-left text-[13px] ${
        active ? 'bg-[#fcf1de]' : 'hover:bg-[#f1f1f1]'
      }`}
    >
      <span className="text-[#15c] flex-1 truncate">{label}</span>
      <span className="text-gray-500 text-[12px]">{count}</span>
    </button>
  );
}

function FeedCard({
  feed,
  state,
  error,
  alreadySubscribed,
  onSubscribe,
}: {
  feed: CatalogFeed;
  state: AddState;
  error?: string;
  alreadySubscribed: boolean;
  onSubscribe: () => void;
}) {
  const favicon = faviconFor(feed.siteUrl);
  const subscribed = alreadySubscribed || state === 'done';

  return (
    <div className="border border-gray-200 rounded p-3 flex gap-3 hover:border-gray-300 bg-white">
      {favicon ? (
        <img src={favicon} alt="" className="h-6 w-6 flex-shrink-0 mt-0.5" />
      ) : (
        <div className="h-6 w-6 bg-[#77a] rounded-sm flex-shrink-0 mt-0.5" />
      )}

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[14px] font-medium text-gray-900 truncate">{feed.title}</span>
          <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200">
            {PLATFORM_LABELS[feed.platform]}
          </span>
        </div>
        <p className="text-[12px] text-gray-600 mt-0.5 line-clamp-2">{feed.description}</p>
        <a
          href={feed.siteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] text-[#15c] hover:underline inline-flex items-center gap-1 mt-1"
        >
          Visit site
          <ExternalLink className="h-3 w-3" />
        </a>
        {state === 'error' && error && <p className="text-[11px] text-red-600 mt-1">{error}</p>}
      </div>

      <div className="flex-shrink-0 self-center">
        {subscribed ? (
          <span className="px-2 py-1 text-[12px] text-green-700 flex items-center gap-1">
            <Check className="h-3.5 w-3.5" />
            Added
          </span>
        ) : (
          <button
            onClick={onSubscribe}
            disabled={state === 'working'}
            className="px-3 py-1.5 text-[12px] font-medium rounded border border-gray-400 text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 flex items-center gap-1"
          >
            {state === 'working' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            {state === 'error' ? 'Retry' : 'Subscribe'}
          </button>
        )}
      </div>
    </div>
  );
}
