import React, { useState } from 'react';
import { Search, X, Music, Loader2 } from 'lucide-react';
import { TrackInfo } from '../types/hud';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTrack: (track: TrackInfo, rawLrc: string) => void;
}

interface SearchResult {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  syncedLyrics?: string;
  plainLyrics?: string;
  lyricsfile?: string;
}

export const SearchModal: React.FC<SearchModalProps> = ({ isOpen, onClose, onSelectTrack }) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searched, setSearched] = useState(false);

  if (!isOpen) return null;

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setSearched(true);
    try {
      const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
      if (res.ok) {
        const data = await res.json();
        setResults(data || []);
      }
    } catch (err) {
      console.error('Search failed:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleChoose = (item: SearchResult) => {
    const track: TrackInfo = {
      title: item.trackName,
      artist: item.artistName,
      album: item.albumName || 'LRCLIB Sync',
      durationMs: Math.round(item.duration * 1000),
      positionMs: 0,
      isPlaying: true,
      playbackRate: 1.0,
      lastUpdatedTimestamp: Date.now(),
    };
    onSelectTrack(track, item.lyricsfile || item.syncedLyrics || item.plainLyrics || '');
    onClose();
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.88)' }}
    >
      {/* 100% SOLID OPAQUE HIGH CONTRAST SEARCH CONTAINER */}
      <div 
        className="w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
        style={{ 
          backgroundColor: '#181826', 
          border: '2px solid #55FFFF',
          color: '#ffffff',
          borderRadius: '12px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.95)'
        }}
      >
        {/* Header */}
        <div 
          className="flex items-center justify-between pb-3"
          style={{ borderBottom: '2px solid #2b2b42' }}
        >
          <div className="flex items-center gap-2.5">
            <Music className="w-5 h-5" style={{ color: '#55FFFF' }} />
            <h2 className="text-base font-bold tracking-wide" style={{ color: '#55FFFF' }}>
              Search Song & Test Lyrics
            </h2>
          </div>
          <button 
            onClick={onClose} 
            className="p-1.5 transition-colors cursor-pointer rounded"
            style={{ color: '#ffffff', backgroundColor: '#2b2b42' }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Input */}
        <form onSubmit={handleSearch} className="flex gap-2 mt-4">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type song or artist (e.g. Starboy, Sweden, Viva La Vida)..."
            className="flex-1 px-3.5 py-2.5 text-xs focus:outline-none rounded"
            style={{
              backgroundColor: '#202034',
              color: '#ffffff',
              border: '1px solid #363654',
            }}
            autoFocus
          />
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 text-xs font-bold transition-all cursor-pointer rounded flex items-center gap-1.5"
            style={{
              backgroundColor: '#55FFFF',
              color: '#000000',
              border: 'none',
            }}
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search
          </button>
        </form>

        {/* Results List */}
        <div className="mt-4 max-h-64 overflow-y-auto flex flex-col gap-2 pr-1">
          {loading ? (
            <div className="text-center py-10 text-xs animate-pulse" style={{ color: '#aaaaaa' }}>
              Searching LRCLIB database...
            </div>
          ) : results.length > 0 ? (
            results.map((r) => (
              <button
                key={r.id}
                onClick={() => handleChoose(r)}
                className="text-left p-3.5 transition-all flex items-center justify-between cursor-pointer rounded-lg group"
                style={{
                  backgroundColor: '#202034',
                  border: '1px solid #363654',
                }}
              >
                <div className="min-w-0 pr-2">
                  <div className="font-bold text-xs truncate" style={{ color: '#ffffff' }}>
                    {r.trackName}
                  </div>
                  <div className="text-[10px] truncate mt-0.5" style={{ color: '#aaaaaa' }}>
                    {r.artistName} {r.albumName ? `• ${r.albumName}` : ''}
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-2">
                  {r.syncedLyrics && (
                    <span 
                      className="px-2 py-0.5 text-[9px] font-bold rounded"
                      style={{ backgroundColor: 'rgba(85,255,85,0.2)', color: '#55FF55', border: '1px solid #55FF55' }}
                    >
                      SYNCED
                    </span>
                  )}
                  <span className="text-[10px]" style={{ color: '#8888aa' }}>
                    {Math.floor(r.duration / 60)}:{String(Math.round(r.duration % 60)).padStart(2, '0')}
                  </span>
                </div>
              </button>
            ))
          ) : searched ? (
            <div className="text-center py-8 text-xs" style={{ color: '#aaaaaa' }}>
              No matching lyrics found. Try another song or artist name.
            </div>
          ) : (
            <div className="text-center py-8 text-xs" style={{ color: '#8888aa' }}>
              Type any song name above to test synced 3D lyrics and beat bouncing immediately.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
