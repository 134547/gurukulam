import React, { useEffect, useState } from 'react';
import { Film, Play, Video } from 'lucide-react';
import { fetchPublicVideosApi, type PublicVideoItem } from '../../services/videoApiClient';
import { VideoPlayerModal } from './VideoPlayerModal';

export const PublicSchoolVideosSection: React.FC = () => {
  const [videos, setVideos] = useState<PublicVideoItem[]>([]);
  const [playing, setPlaying] = useState<PublicVideoItem | null>(null);

  useEffect(() => {
    let active = true;
    fetchPublicVideosApi()
      .then((res) => {
        if (active) setVideos(res.videos);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Only render when real public videos exist (no fake placeholders)
  if (videos.length === 0) return null;

  return (
    <section id="videos" className="px-4 sm:px-6 lg:px-8 py-8">
      <div className="max-w-[1200px] mx-auto space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-[#0b245b]">
              <Video className="w-3.5 h-3.5 text-[#e5a91f]" />
              Campus Media &amp; Messages
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-black text-[#0b245b] mt-1">
              School Videos
            </h2>
          </div>
          <span className="text-xs font-bold text-stone-500">
            {videos.length} {videos.length === 1 ? 'Video' : 'Videos'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {videos.slice(0, 6).map((vid) => (
            <button
              key={vid.id}
              type="button"
              onClick={() => setPlaying(vid)}
              className="group rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-xs hover:shadow-md hover:border-[#0b245b]/30 transition-all text-left cursor-pointer flex flex-col"
            >
              <div className="relative aspect-video w-full bg-gradient-to-br from-[#071940] via-[#0b245b] to-[#1a408c] overflow-hidden">
                {vid.thumbnailUrl ? (
                  <img
                    src={vid.thumbnailUrl}
                    alt={vid.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Film className="w-12 h-12 text-white/30" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="w-12 h-12 rounded-full bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </span>
                </div>
                <span className="absolute top-2.5 left-2.5 rounded-full bg-[#0b245b]/90 text-[#fff1b8] px-2.5 py-0.5 text-[10px] font-black">
                  {vid.category}
                </span>
              </div>
              <div className="p-3.5 space-y-1">
                <h3 className="text-sm font-black text-[#0f1b33] line-clamp-2">{vid.title}</h3>
                {vid.description && (
                  <p className="text-xs text-stone-600 line-clamp-2">{vid.description}</p>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>

      {playing && (
        <VideoPlayerModal
          video={{ ...playing, scope: 'all' }}
          onClose={() => setPlaying(null)}
        />
      )}
    </section>
  );
};
