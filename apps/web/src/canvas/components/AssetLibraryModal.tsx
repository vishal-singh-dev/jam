import React, { useEffect, useState, useCallback } from 'react';
import { AssetResponse, listUserAssets } from '../../api/assets';
import { setCachedAssetUrl } from '../assetResolver';

export interface AssetLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertAsset: (asset: AssetResponse, asCategory: 'image' | 'sticker' | 'background') => Promise<void> | void;
}

type FilterTab = 'all' | 'image' | 'gif' | 'sticker' | 'background';

export const AssetLibraryModal: React.FC<AssetLibraryModalProps> = ({
  isOpen,
  onClose,
  onInsertAsset,
}) => {
  const [assets, setAssets] = useState<AssetResponse[]>([]);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insertingId, setInsertingId] = useState<string | null>(null);

  const loadAssets = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await listUserAssets(filter === 'all' ? undefined : filter, 1, 50);
      const items = res.items || [];
      for (const item of items) {
        if (item.url) {
          setCachedAssetUrl(item.id, item.url, item);
        }
      }
      setAssets(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load uploaded assets.');
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    if (isOpen) {
      void loadAssets();
    }
  }, [isOpen, loadAssets]);

  if (!isOpen) return null;

  const handleUseAsset = async (
    asset: AssetResponse,
    category: 'image' | 'sticker' | 'background'
  ) => {
    setInsertingId(asset.id);
    try {
      await onInsertAsset(asset, category);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to insert asset.');
    } finally {
      setInsertingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-gray-900">My Uploaded Media Library</h2>
            <p className="text-xs text-gray-500">
              Reuse your uploaded images, animated GIFs, stickers, and backgrounds
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 font-bold"
            aria-label="Close media library"
          >
            ✕
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="px-5 py-2.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            {(['all', 'image', 'gif', 'sticker', 'background'] as FilterTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 rounded-full text-xs font-medium capitalize transition-colors ${
                  filter === tab
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
                }`}
              >
                {tab === 'all' ? 'All Media' : tab === 'gif' ? 'GIFs' : `${tab}s`}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadAssets()}
            className="text-xs text-blue-600 hover:underline font-medium"
          >
            Refresh
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {isLoading ? (
            <div className="py-16 text-center text-sm text-gray-500">
              Loading uploaded assets...
            </div>
          ) : assets.length === 0 ? (
            <div className="py-16 text-center text-sm text-gray-500">
              No uploaded assets found yet. Upload an image, sticker, GIF, or background from the toolbar first.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {assets.map((asset) => {
                const isBusy = insertingId === asset.id;
                return (
                  <div
                    key={asset.id}
                    className="border border-gray-200 rounded-xl overflow-hidden bg-white shadow-sm flex flex-col"
                  >
                    <div className="h-36 bg-gray-100 flex items-center justify-center overflow-hidden relative">
                      {asset.url ? (
                        <img
                          src={asset.url}
                          alt={asset.original_filename}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-xs text-gray-400">Preview unavailable</span>
                      )}
                      <span className="absolute top-2 right-2 text-[10px] px-2 py-0.5 rounded-full bg-black/65 text-white font-semibold uppercase">
                        {asset.is_animated ? 'GIF' : asset.media_type}
                      </span>
                    </div>

                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <p
                          className="text-xs font-semibold text-gray-800 truncate"
                          title={asset.original_filename}
                        >
                          {asset.original_filename}
                        </p>
                        <p className="text-[11px] text-gray-400">
                          {asset.width && asset.height ? `${asset.width}×${asset.height} • ` : ''}
                          {(asset.byte_size / 1024).toFixed(1)} KB
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUseAsset(asset, 'image')}
                          className="flex-1 px-2 py-1 text-[11px] font-medium bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                        >
                          Use Image
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUseAsset(asset, 'sticker')}
                          className="px-2 py-1 text-[11px] font-medium bg-amber-100 text-amber-800 rounded hover:bg-amber-200 disabled:opacity-50"
                        >
                          Sticker
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUseAsset(asset, 'background')}
                          className="px-2 py-1 text-[11px] font-medium bg-gray-100 text-gray-700 rounded hover:bg-gray-200 disabled:opacity-50"
                        >
                          Bg
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
