import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';

// Owner-only list of accounts. Rows come from the admin_list_users() database function,
// which refuses anyone not listed in app_admins and returns no reading or subscription details.

interface Account {
  id: string;
  email: string | null;
  created_at: string;
  email_confirmed_at: string | null;
  last_sign_in_at: string | null;
  feeds: number;
  folders: number;
  last_read_at: string | null;
  is_admin: boolean;
}

type SortKey = 'created_at' | 'last_sign_in_at' | 'last_read_at' | 'feeds' | 'email';

const when = (d: string | null) =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

function Th({ k, sort, onSort, right, children }: { k: SortKey; sort: SortKey; onSort: (k: SortKey) => void; right?: boolean; children: React.ReactNode }) {
  return (
    <th className={`pb-2 font-semibold whitespace-nowrap ${right ? 'text-right pl-4' : 'text-left pr-4'}`}>
      <button
        type="button"
        onClick={() => onSort(k)}
        className={`uppercase tracking-wide hover:text-gray-900 ${sort === k ? 'text-gray-900 underline' : ''}`}
      >
        {children}
      </button>
    </th>
  );
}

export function AccountsPage() {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('created_at');

  const { data, error, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['admin-accounts'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_list_users');
      if (error) throw error;
      return (data ?? []) as Account[];
    },
    staleTime: 60_000,
    retry: false,
  });

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (data ?? []).filter((a) => !q || (a.email ?? '').toLowerCase().includes(q));
    return [...list].sort((a, b) => {
      if (sort === 'email') return (a.email ?? '').localeCompare(b.email ?? '');
      if (sort === 'feeds') return b.feeds - a.feeds;
      return (b[sort] ?? '').localeCompare(a[sort] ?? ''); // newest first, never-happened last
    });
  }, [data, query, sort]);

  const unconfirmed = (data ?? []).filter((a) => !a.email_confirmed_at).length;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-4">
          <Link to="/" className="flex items-center gap-1 text-[14px] text-[#15c] hover:underline">
            <ArrowLeft className="h-4 w-4" /> Back to Reader
          </Link>
          <h1 className="text-xl font-normal text-gray-900">Accounts</h1>
          <Link to="/stats" className="text-[14px] text-[#15c] hover:underline">Usage stats</Link>
          <button
            type="button"
            onClick={() => refetch()}
            className="ml-auto flex items-center gap-1 text-[13px] text-gray-600 hover:text-gray-900"
            disabled={isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-4">
        {isLoading && <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>}
        {error && (
          <p className="rounded border border-red-200 bg-red-50 px-4 py-3 text-[14px] text-red-700">
            {(error as { message?: string }).message === 'not allowed'
              ? 'This page is only available to the site owner.'
              : `Couldn't load accounts: ${(error as { message?: string }).message || 'unknown error'}`}
          </p>
        )}
        {data && (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <p className="text-[14px] text-gray-700">
                {data.length.toLocaleString('en-US')} {data.length === 1 ? 'account' : 'accounts'}
                {unconfirmed > 0 && <span className="text-gray-500"> · {unconfirmed} unconfirmed</span>}
              </p>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by email"
                className="ml-auto w-64 rounded border border-gray-300 px-3 py-1.5 text-[14px] focus:outline-none focus:border-[#4d90fe]"
              />
            </div>

            <div className="rounded border border-gray-200 bg-white p-4 overflow-x-auto">
              {rows.length === 0 ? (
                <p className="text-[14px] text-gray-500">{query ? 'No accounts match.' : 'No accounts yet.'}</p>
              ) : (
                <table className="w-full text-[14px]">
                  <thead>
                    <tr className="text-[12px] text-gray-500">
                      <Th sort={sort} onSort={setSort} k="email">Email</Th>
                      <Th sort={sort} onSort={setSort} k="created_at" right>Signed up</Th>
                      <Th sort={sort} onSort={setSort} k="last_sign_in_at" right>Last sign-in</Th>
                      <Th sort={sort} onSort={setSort} k="last_read_at" right>Last read</Th>
                      <Th sort={sort} onSort={setSort} k="feeds" right>Feeds</Th>
                      <th className="pb-2 pl-4 text-right font-semibold uppercase tracking-wide whitespace-nowrap">Folders</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((a) => (
                      <tr key={a.id} className="border-t border-gray-100">
                        <td className="py-1.5 pr-4 text-gray-900">
                          {a.email ?? <span className="text-gray-500">(no email)</span>}
                          {a.is_admin && <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700">owner</span>}
                          {!a.email_confirmed_at && <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700">unconfirmed</span>}
                        </td>
                        <td className="py-1.5 pl-4 text-right tabular-nums text-gray-700 whitespace-nowrap">{when(a.created_at)}</td>
                        <td className="py-1.5 pl-4 text-right tabular-nums text-gray-700 whitespace-nowrap">{when(a.last_sign_in_at)}</td>
                        <td className="py-1.5 pl-4 text-right tabular-nums text-gray-700 whitespace-nowrap">{when(a.last_read_at)}</td>
                        <td className="py-1.5 pl-4 text-right tabular-nums text-gray-700">{Number(a.feeds).toLocaleString('en-US')}</td>
                        <td className="py-1.5 pl-4 text-right tabular-nums text-gray-700">{Number(a.folders).toLocaleString('en-US')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
