import { useState } from 'react';
import { Loader2 } from 'lucide-react';

// Unsubscribing is one tap away in the sidebar, which is easy to hit by accident on a phone,
// so the actual removal always goes through this confirmation.
export function UnsubscribeDialog({
  feedTitle,
  onConfirm,
  onClose,
}: {
  feedTitle: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setWorking(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setWorking(false);
      setError(err instanceof Error ? err.message : 'Could not unsubscribe. Please try again.');
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-[60]"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-t-lg sm:rounded-lg shadow-xl w-full sm:max-w-sm sm:mx-4 p-6 pb-8 sm:pb-6"
        role="dialog"
        aria-labelledby="unsubscribe-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="unsubscribe-title" className="text-lg font-semibold text-gray-900">
          Unsubscribe?
        </h2>
        <p className="mt-1 text-[14px] text-gray-600">
          <span className="font-medium text-gray-900">{feedTitle}</span> will be removed from your
          subscriptions and its items will disappear from your lists. You can subscribe again at any
          time.
        </p>
        {error && <p className="mt-3 text-[13px] text-red-600">{error}</p>}
        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={working}
            className="px-4 py-2.5 sm:py-2 text-[14px] rounded bg-gray-100 text-gray-900 hover:bg-gray-200 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={working}
            className="px-4 py-2.5 sm:py-2 text-[14px] rounded bg-[#dd4b39] text-white hover:bg-[#c23321] disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {working && <Loader2 className="h-4 w-4 animate-spin" />}
            Unsubscribe
          </button>
        </div>
      </div>
    </div>
  );
}
