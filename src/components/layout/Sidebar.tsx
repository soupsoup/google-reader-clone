import { useState, useCallback } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Compass,
  Star,
  Trash2,
} from 'lucide-react';
import type { ViewState, FolderWithFeeds, FeedWithUnread } from '../../types';
import { useFeeds } from '../../hooks/useFeeds';
import { UnsubscribeDialog } from '../feeds/UnsubscribeDialog';

interface SidebarProps {
  collapsed: boolean;
  organizedFeeds?: {
    folders: FolderWithFeeds[];
    unfolderedFeeds: FeedWithUnread[];
    totalUnread: number;
  };
  currentView: ViewState;
  onSelectView: (view: ViewState) => void;
  onAddFeed: () => void;
  onOpenDiscover: () => void;
  onCloseSidebar?: () => void;
}

export function Sidebar({
  collapsed,
  organizedFeeds,
  currentView,
  onSelectView,
  onAddFeed,
  onOpenDiscover,
  onCloseSidebar,
}: SidebarProps) {
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [expandedSubscriptions, setExpandedSubscriptions] = useState(true);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [contextMenu, setContextMenu] = useState<{ feedId: string; x: number; y: number } | null>(null);
  const [pendingUnsubscribe, setPendingUnsubscribe] = useState<{ id: string; title: string } | null>(null);
  const { createFolder, removeFeed, moveFeedToFolder } = useFeeds();

  const toggleFolder = (folderId: string) => {
    setExpandedFolders(prev => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    await createFolder(newFolderName.trim());
    setNewFolderName('');
    setShowNewFolder(false);
  };

  const isActive = (type: string, id?: string) => {
    return currentView.type === type && currentView.id === id;
  };

  const handleDragStart = useCallback((e: React.DragEvent, feedId: string) => {
    e.dataTransfer.setData('text/plain', feedId);
    e.dataTransfer.effectAllowed = 'move';
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault(); // Allow drop
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback(async (e: React.DragEvent, folderId: string | null) => {
    e.preventDefault();
    const feedId = e.dataTransfer.getData('text/plain');
    if (feedId) {
      await moveFeedToFolder({ feedId, folderId });
    }
  }, [moveFeedToFolder]);

  const handleViewSelect = (view: ViewState) => {
    onSelectView(view);
    // Only close sidebar on mobile/tablet (below lg breakpoint)
    if (onCloseSidebar && window.innerWidth < 1024) {
      onCloseSidebar();
    }
  };

  const feedTitle = (feedId: string) => {
    const feeds = [
      ...(organizedFeeds?.folders.flatMap(f => f.feeds) || []),
      ...(organizedFeeds?.unfolderedFeeds || []),
    ];
    const feed = feeds.find(f => f.id === feedId);
    return feed?.custom_title || feed?.title || 'This feed';
  };

  const confirmUnsubscribe = async () => {
    if (!pendingUnsubscribe) return;
    await removeFeed(pendingUnsubscribe.id);
    // Don't leave the reader on a feed they no longer subscribe to.
    if (currentView.type === 'feed' && currentView.id === pendingUnsubscribe.id) {
      onSelectView({ type: 'all', title: 'All items' });
    }
  };

  if (collapsed) {
    return null;
  }

  return (
    <>
      {/* Mobile overlay backdrop */}
      <div
        className="fixed inset-0 bg-black/50 z-40 lg:hidden"
        onClick={onCloseSidebar}
      />

      <aside className="fixed lg:static inset-y-0 left-0 w-56 border-r border-gray-300 bg-white flex-shrink-0 overflow-y-auto z-50">
        <nav className="py-3">
        {/* Subscribe button */}
        <div className="px-3 mb-2">
          <button
            onClick={onAddFeed}
            className="w-full py-2 px-4 bg-[#dd4b39] hover:bg-[#c23321] text-white text-[14px] font-bold rounded shadow-sm"
          >
            SUBSCRIBE
          </button>
        </div>

        {/* Discover */}
        <div className="px-3 mb-4">
          <button
            onClick={() => {
              onOpenDiscover();
              if (onCloseSidebar && window.innerWidth < 1024) onCloseSidebar();
            }}
            className="w-full py-1.5 px-4 flex items-center justify-center gap-1.5 text-[13px] text-[#15c] border border-gray-300 rounded hover:bg-[#f1f1f1]"
          >
            <Compass className="h-4 w-4" />
            Discover feeds
          </button>
        </div>

        {/* Home */}
        <button
          onClick={() => handleViewSelect({ type: 'all', title: 'All items' })}
          className={`w-full flex items-center gap-2 px-4 py-1.5 text-left text-[14px] ${
            isActive('all')
              ? 'bg-[#fcf1de]'
              : 'hover:bg-[#f1f1f1]'
          }`}
        >
          <span className="text-[#15c]">Home</span>
        </button>

        <hr className="my-2 mx-3 border-gray-200" />

        {/* All items */}
        <button
          onClick={() => handleViewSelect({ type: 'all', title: 'All items' })}
          className={`w-full flex items-center gap-2 px-4 py-1.5 text-left text-[14px] ${
            isActive('all')
              ? 'bg-[#fcf1de]'
              : 'hover:bg-[#f1f1f1]'
          }`}
        >
          <ChevronDown className="h-3 w-3 text-gray-500" />
          <span className="text-[#15c]">All items</span>
          {(organizedFeeds?.totalUnread || 0) > 0 && (
            <span className="text-gray-600">({organizedFeeds?.totalUnread})</span>
          )}
        </button>

        {/* Starred items */}
        <button
          onClick={() => handleViewSelect({ type: 'starred', title: 'Starred items' })}
          className={`w-full flex items-center gap-2 px-4 py-1.5 text-left text-[14px] ${
            isActive('starred')
              ? 'bg-[#fcf1de]'
              : 'hover:bg-[#f1f1f1]'
          }`}
        >
          <Star className="h-4 w-4 text-[#e8b600] fill-[#e8b600]" />
          <span className="text-[#15c]">Starred items</span>
        </button>

        <hr className="my-2 mx-3 border-gray-200" />

        {/* Subscriptions header */}
        <button
          onClick={() => setExpandedSubscriptions(!expandedSubscriptions)}
          className="w-full flex items-center gap-1 px-3 py-1.5 text-left text-[14px] font-bold text-gray-700 hover:bg-[#f1f1f1]"
        >
          {expandedSubscriptions ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
          Subscriptions
        </button>

        {expandedSubscriptions && (
          <div className="ml-2">
            {/* Folders */}
            {organizedFeeds?.folders.map(folder => (
              <div
                key={folder.id}
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, folder.id)}
              >
                <button
                  onClick={() => toggleFolder(folder.id)}
                  className={`w-full flex items-center gap-1 px-3 py-1 text-left text-[14px] ${
                    isActive('folder', folder.id)
                      ? 'bg-[#fcf1de]'
                      : 'hover:bg-[#f1f1f1]'
                  }`}
                >
                  {expandedFolders.has(folder.id) ? (
                    <ChevronDown className="h-3 w-3 text-gray-500" />
                  ) : (
                    <ChevronRight className="h-3 w-3 text-gray-500" />
                  )}
                  <span className="text-[#15c] flex-1 truncate">{folder.name}</span>
                  {folder.unread_count > 0 && (
                    <span className="text-gray-600">({folder.unread_count})</span>
                  )}
                </button>

                {expandedFolders.has(folder.id) && (
                  <div className="ml-4">
                    {folder.feeds.map(feed => (
                      <FeedItem
                        key={feed.id}
                        feed={feed}
                        isActive={isActive('feed', feed.id)}
                        onSelect={() =>
                          handleViewSelect({
                            type: 'feed',
                            id: feed.id,
                            title: feed.custom_title || feed.title,
                          })
                        }
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({ feedId: feed.id, x: e.clientX, y: e.clientY });
                        }}
                        onDragStart={handleDragStart}
                        onUnsubscribe={() =>
                          setPendingUnsubscribe({
                            id: feed.id,
                            title: feed.custom_title || feed.title,
                          })
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}

            {/* Unfoldered feeds */}
            <div
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, null)}
            >
              {organizedFeeds?.unfolderedFeeds.map(feed => (
                <FeedItem
                  key={feed.id}
                  feed={feed}
                  isActive={isActive('feed', feed.id)}
                  onSelect={() =>
                    handleViewSelect({
                      type: 'feed',
                      id: feed.id,
                      title: feed.custom_title || feed.title,
                    })
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({ feedId: feed.id, x: e.clientX, y: e.clientY });
                  }}
                  onDragStart={handleDragStart}
                  onUnsubscribe={() =>
                    setPendingUnsubscribe({
                      id: feed.id,
                      title: feed.custom_title || feed.title,
                    })
                  }
                />
              ))}
            </div>

            {/* New folder input */}
            {showNewFolder ? (
              <div className="px-3 py-1">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="New folder name"
                  className="w-full px-2 py-1 text-[14px] border border-gray-400 rounded bg-white focus:outline-none focus:ring-1 focus:ring-[#15c]"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateFolder();
                    if (e.key === 'Escape') {
                      setShowNewFolder(false);
                      setNewFolderName('');
                    }
                  }}
                  onBlur={() => {
                    if (!newFolderName.trim()) {
                      setShowNewFolder(false);
                    }
                  }}
                />
              </div>
            ) : (
              <button
                onClick={() => setShowNewFolder(true)}
                className="w-full flex items-center gap-1 px-4 py-1 text-left text-[14px] text-[#15c] hover:underline hover:bg-[#f1f1f1]"
              >
                + New folder
              </button>
            )}
          </div>
        )}
      </nav>

      {/* Context menu */}
      {contextMenu && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => setContextMenu(null)}
          />
          <div
            className="fixed bg-white rounded shadow-lg border border-gray-300 py-1 z-20"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            <button
              onClick={() => {
                setPendingUnsubscribe({
                  id: contextMenu.feedId,
                  title: feedTitle(contextMenu.feedId),
                });
                setContextMenu(null);
              }}
              className="w-full px-4 py-2 text-left text-[14px] text-red-600 hover:bg-gray-100 flex items-center gap-2"
            >
              <Trash2 className="h-4 w-4" />
              Unsubscribe
            </button>
          </div>
        </>
      )}
      </aside>

      {pendingUnsubscribe && (
        <UnsubscribeDialog
          feedTitle={pendingUnsubscribe.title}
          onConfirm={confirmUnsubscribe}
          onClose={() => setPendingUnsubscribe(null)}
        />
      )}
    </>
  );
}

interface FeedItemProps {
  feed: FeedWithUnread;
  isActive: boolean;
  onSelect: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onDragStart: (e: React.DragEvent, feedId: string) => void;
  onUnsubscribe: () => void;
}

function FeedItem({ feed, isActive, onSelect, onContextMenu, onDragStart, onUnsubscribe }: FeedItemProps) {
  const title = feed.custom_title || feed.title;

  return (
    <div
      className={`w-full flex items-center gap-2 px-3 py-1.5 lg:py-1 text-left text-[14px] group ${
        isActive
          ? 'bg-[#fcf1de]'
          : 'hover:bg-[#f1f1f1]'
      }`}
    >
      <button
        draggable="true"
        onDragStart={(e) => onDragStart(e, feed.id)}
        onClick={onSelect}
        onContextMenu={onContextMenu}
        className="flex items-center gap-2 flex-1 min-w-0"
      >
        {feed.favicon_url ? (
          <img src={feed.favicon_url} alt="" className="h-4 w-4 flex-shrink-0" />
        ) : (
          <div className="h-4 w-4 bg-[#77a] rounded-sm flex-shrink-0" />
        )}
        <span className="text-[#15c] flex-1 truncate">
          {title}
        </span>
        {feed.unread_count > 0 && (
          <span className="text-gray-600">({feed.unread_count})</span>
        )}
      </button>
      {/* Always visible: touch devices have no hover, so a hover-only control is unreachable. */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onUnsubscribe();
        }}
        className="flex-shrink-0 p-2 lg:p-1 -my-1 lg:my-0 hover:bg-red-100 active:bg-red-100 rounded"
        title="Unsubscribe"
        aria-label={`Unsubscribe from ${title}`}
      >
        <Trash2 className="h-4 w-4 lg:h-3.5 lg:w-3.5 text-gray-400 hover:text-red-600" />
      </button>
    </div>
  );
}
