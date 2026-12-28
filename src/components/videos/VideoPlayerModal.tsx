import React from 'react';
import { Calendar, Globe2, GraduationCap, X } from 'lucide-react';
import type { VideoCategory, VideoScope, VideoSourceType } from '../../types/videos';

export interface PlayableVideoItem {
  id: string;
  title: string;
  description?: string;
  scope?: VideoScope;
  className?: string;
  subject?: string;
  category: VideoCategory;
  sourceType: VideoSourceType;
  videoUrl: string;
  embedUrl: string;
  thumbnailUrl?: string;
  uploadedBy?: string;
  createdAt?: string;
}

interface VideoPlayerModalProps {
  video: PlayableVideoItem;
  onClose: () => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({ video, onClose }) => {
  const isEmbed = Boolean(video.embedUrl);
  const dateLabel = video.createdAt
    ? new Date(video.createdAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#040d21]/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl bg-[#071940] border border-[#e5a91f]/40 shadow-2xl overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3 flex items-start justify-between gap-3 border-b border-white/10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              {video.scope === 'class' && video.className ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/25 border border-purple-300/40 px-2 py-0.5 text-[10px] font-black text-purple-100">
                  <GraduationCap className="w-3 h-3" /> {video.className}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/25 border border-emerald-300/40 px-2 py-0.5 text-[10px] font-black text-emerald-100">
                  <Globe2 className="w-3 h-3" /> Everyone / All Classes
                </span>
              )}
              <span className="rounded-full bg-[#e5a91f]/20 border border-[#e5a91f]/40 px-2 py-0.5 text-[10px] font-bold text-[#fff1b8]">
                {video.category}
              </span>
              {video.subject && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white/90">
                  {video.subject}
                </span>
              )}
            </div>
            <h3 className="text-sm sm:text-base font-black text-white truncate">{video.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
            aria-label="Close video player"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-black aspect-video w-full">
          {isEmbed ? (
            <iframe
              src={video.embedUrl}
              title={video.title}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <video
              src={video.videoUrl}
              poster={video.thumbnailUrl || undefined}
              controls
              playsInline
              autoPlay
              className="w-full h-full bg-black object-contain"
            />
          )}
        </div>

        {(video.description || video.uploadedBy || dateLabel) && (
          <div className="px-4 sm:px-5 py-3 bg-[#081b45] space-y-1.5 text-xs">
            {video.description && (
              <p className="text-white/90 whitespace-pre-wrap leading-relaxed">
                {video.description}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/65 pt-1">
              <span>{video.uploadedBy ? `Uploaded by ${video.uploadedBy}` : ''}</span>
              {dateLabel && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> {dateLabel}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
