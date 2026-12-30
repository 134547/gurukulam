import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  Image as ImageIcon,
  Megaphone,
  X,
} from 'lucide-react';
import type {
  GalleryAlbumRecord,
  PublicWebsiteFeed,
  PublicWebsitePost,
} from '../../types/websiteHub';
import { fetchPublicWebsiteFeedApi } from '../../services/websiteHubApiClient';

interface PublicWebsiteSectionsProps {
  onOpenPost: (slug: string) => void;
}

export const PublicWebsiteSections: React.FC<PublicWebsiteSectionsProps> = ({
  onOpenPost,
}) => {
  const [feed, setFeed] = useState<PublicWebsiteFeed | null>(null);
  const [hwClassFilter, setHwClassFilter] = useState('ALL');
  const [activeAlbum, setActiveAlbum] = useState<{
    album: GalleryAlbumRecord;
    index: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetchPublicWebsiteFeedApi()
      .then((res) => {
        if (active) setFeed(res);
      })
      .catch(() => {
        // Keep page clean if feed fetch fails transiently
      });
    return () => {
      active = false;
    };
  }, []);

  const hwClasses = useMemo(() => {
    const set = new Set<string>();
    (feed?.homework || []).forEach((p) => {
      if (p.className) set.add(p.className);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [feed?.homework]);

  const filteredHomework = useMemo(() => {
    const list = feed?.homework || [];
    if (hwClassFilter === 'ALL') return list;
    return list.filter((p) => (p.className || '').toUpperCase() === hwClassFilter.toUpperCase());
  }, [feed?.homework, hwClassFilter]);

  if (
    !feed ||
    (feed.totalPublished === 0 && feed.gallery.length === 0)
  ) {
    return null;
  }

  const renderPostGrid = (items: PublicWebsitePost[], emptyText: string) => {
    if (items.length === 0) {
      return (
        <p className="text-xs text-slate-500 bg-white/70 border border-slate-200 rounded-2xl p-6 text-center">
          {emptyText}
        </p>
      );
    }
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.slice(0, 9).map((post) => {
          const thumb = post.attachments.find((a) => a.kind === 'image');
          const pdfCount = post.attachments.filter((a) => a.kind === 'pdf').length;
          return (
            <button
              key={post.id}
              type="button"
              onClick={() => onOpenPost(post.slug)}
              className="group text-left rounded-2xl bg-white border border-slate-200/90 hover:border-[#0b245b]/35 shadow-xs hover:shadow-md transition overflow-hidden flex flex-col cursor-pointer"
            >
              {thumb && (
                <div className="h-40 w-full overflow-hidden bg-slate-100">
                  <img
                    src={thumb.url}
                    alt={post.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                </div>
              )}
              <div className="p-4 flex-1 flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-blue-50 text-[#0b245b] px-2 py-0.5 text-[10px] font-bold">
                    {post.category}
                  </span>
                  {post.className && (
                    <span className="rounded-md bg-amber-50 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                      {post.className}
                    </span>
                  )}
                  {post.subject && (
                    <span className="rounded-md bg-slate-100 text-slate-700 px-2 py-0.5 text-[10px] font-semibold">
                      {post.subject}
                    </span>
                  )}
                </div>
                <h3 className="font-display text-base font-extrabold text-[#0f1b33] group-hover:text-[#0b245b] line-clamp-2">
                  {post.title}
                </h3>
                <p className="text-xs text-slate-600 line-clamp-2 flex-1">{post.description}</p>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-[#0b245b]" />
                    {post.publishDate}
                    {pdfCount > 0 && (
                      <span className="ml-1.5 inline-flex items-center gap-0.5 text-rose-700 font-bold">
                        <FileText className="w-3 h-3" /> {pdfCount} PDF
                      </span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#0b245b]">
                    Read <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-8 sm:space-y-10 px-3.5 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="max-w-[1360px] mx-auto space-y-10">
        {/* Latest Notices */}
        {feed.notices.length > 0 && (
          <section id="notices" className="space-y-4 scroll-mt-20">
            <div className="flex items-end justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0b245b]">
                  <Megaphone className="w-4 h-4 text-[#e5a91f]" />
                  Latest Notices
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-black text-[#0f1b33] tracking-tight mt-0.5">
                  School Announcements &amp; Circulars
                </h2>
              </div>
            </div>
            {renderPostGrid(feed.notices, 'No notices published yet.')}
          </section>
        )}

        {/* Class-wise Homework */}
        {feed.homework.length > 0 && (
          <section id="homework" className="space-y-4 scroll-mt-20">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
                  <BookOpen className="w-4 h-4 text-indigo-600" />
                  Class-wise Homework
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-black text-[#0f1b33] tracking-tight mt-0.5">
                  Daily Homework &amp; Study Tasks
                </h2>
              </div>
              {hwClasses.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHwClassFilter('ALL')}
                    className={`rounded-full px-3 py-1 text-xs font-bold border cursor-pointer transition ${
                      hwClassFilter === 'ALL'
                        ? 'bg-[#0b245b] text-white border-[#0b245b]'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    All Classes
                  </button>
                  {hwClasses.map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => setHwClassFilter(cls)}
                      className={`rounded-full px-3 py-1 text-xs font-bold border cursor-pointer transition ${
                        hwClassFilter === cls
                          ? 'bg-[#0b245b] text-white border-[#0b245b]'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {cls}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {renderPostGrid(filteredHomework, 'No homework published for this class yet.')}
          </section>
        )}

        {/* Exam Updates & Holiday Announcements */}
        {(feed.exams.length > 0 || feed.holidays.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {feed.exams.length > 0 && (
              <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2 text-[#0b245b]">
                  <ClipboardList className="w-5 h-5 text-[#e5a91f]" />
                  <h3 className="font-display text-xl font-black">Exam Updates</h3>
                </div>
                <div className="divide-y divide-slate-100">
                  {feed.exams.slice(0, 6).map((post) => (
                    <button
                      key={post.id}
                      type="button"
                      onClick={() => onOpenPost(post.slug)}
                      className="w-full py-3 text-left flex items-start justify-between gap-3 hover:bg-blue-50/40 rounded-xl px-2 transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#0f1b33] truncate">{post.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{post.description}</p>
                      </div>
                      <span className="text-[11px] font-bold text-[#0b245b] whitespace-nowrap shrink-0">
                        {post.eventDate || post.publishDate}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {feed.holidays.length > 0 && (
              <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2 text-[#0b245b]">
                  <CalendarDays className="w-5 h-5 text-emerald-600" />
                  <h3 className="font-display text-xl font-black">Holiday Announcements</h3>
                </div>
                <div className="divide-y divide-slate-100">
                  {feed.holidays.slice(0, 6).map((post) => (
                    <button
                      key={post.id}
                      type="button"
                      onClick={() => onOpenPost(post.slug)}
                      className="w-full py-3 text-left flex items-start justify-between gap-3 hover:bg-emerald-50/40 rounded-xl px-2 transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#0f1b33] truncate">{post.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{post.description}</p>
                      </div>
                      <span className="text-[11px] font-bold text-emerald-700 whitespace-nowrap shrink-0">
                        {post.eventDate || post.publishDate}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* Photo Gallery */}
        {feed.gallery.length > 0 && (
          <section id="gallery" className="space-y-4 scroll-mt-20">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                <ImageIcon className="w-4 h-4 text-emerald-600" />
                Photo Gallery
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-[#0f1b33] tracking-tight mt-0.5">
                Campus Events &amp; Memories
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {feed.gallery.map((album) => (
                <button
                  key={album.id}
                  type="button"
                  onClick={() => setActiveAlbum({ album, index: 0 })}
                  className="group text-left rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs hover:shadow-md transition cursor-pointer"
                >
                  <div className="aspect-[16/10] bg-slate-100 overflow-hidden relative">
                    {album.photos[0] && (
                      <img
                        src={album.photos[0].url}
                        alt={album.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    )}
                    <span className="absolute bottom-2 right-2 rounded-full bg-[#0b245b]/85 text-white px-2.5 py-0.5 text-[11px] font-bold">
                      {album.photos.length} Photos
                    </span>
                  </div>
                  <div className="p-4">
                    <p className="text-[11px] font-semibold text-slate-500">{album.eventDate}</p>
                    <h3 className="font-display text-base font-extrabold text-[#0f1b33] mt-0.5">
                      {album.title}
                    </h3>
                    {album.description && (
                      <p className="text-xs text-slate-600 line-clamp-2 mt-1">{album.description}</p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Album Lightbox */}
      {activeAlbum && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4"
          onClick={() => setActiveAlbum(null)}
        >
          <div
            className="w-full max-w-4xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-white">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold">{activeAlbum.album.title}</h3>
                <p className="text-xs text-slate-300">
                  {activeAlbum.index + 1} / {activeAlbum.album.photos.length} ·{' '}
                  {activeAlbum.album.eventDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveAlbum(null)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="relative rounded-2xl overflow-hidden bg-black flex items-center justify-center max-h-[72dvh]">
              <img
                src={activeAlbum.album.photos[activeAlbum.index]?.url}
                alt={activeAlbum.album.title}
                className="max-h-[72dvh] w-auto object-contain"
              />
              {activeAlbum.album.photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveAlbum((prev) =>
                        prev
                          ? {
                              ...prev,
                              index:
                                (prev.index - 1 + prev.album.photos.length) %
                                prev.album.photos.length,
                            }
                          : null
                      )
                    }
                    className="absolute left-3 p-2 rounded-full bg-black/50 text-white hover:bg-black/75 cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveAlbum((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: (prev.index + 1) % prev.album.photos.length,
                            }
                          : null
                      )
                    }
                    className="absolute right-3 p-2 rounded-full bg-black/50 text-white hover:bg-black/75 cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
            {activeAlbum.album.description && (
              <p className="text-xs text-slate-300 text-center">{activeAlbum.album.description}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
