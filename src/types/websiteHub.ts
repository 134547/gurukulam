export const POST_CATEGORIES = [
  'General Notice',
  'Homework',
  'Exam Notice',
  'Holiday Notice',
  'School Event',
  'Parents Notice',
  'Teachers Notice',
  'School Van Notice',
  'Other',
] as const;

export type PostCategory = (typeof POST_CATEGORIES)[number];

export type PostStatus = 'Draft' | 'Published' | 'Unpublished';

export const WHATSAPP_GROUP_CATEGORIES = [
  'General',
  'Hostel',
  'School',
  'Class-wise Groups',
  'Parents Groups',
  'Teachers Groups',
  'Homework Groups',
  'Notice Groups',
  'School Van Group',
  'Other Groups',
] as const;

export type WhatsAppGroupCategory = (typeof WHATSAPP_GROUP_CATEGORIES)[number];

export type WhatsAppShareStatus = 'Pending' | 'Shared' | 'Failed';

export interface WhatsAppGroupRecord {
  id: string;
  name: string;
  category: WhatsAppGroupCategory;
  subLabel: string;
  inviteLink: string;
  groupJid?: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PostAttachmentRecord {
  id: string;
  postId?: string;
  kind: 'image' | 'pdf';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  caption?: string;
  storageProvider?: 'imagekit' | 'turso';
  createdAt: string;
}

export interface WebsitePostRecord {
  id: string;
  slug: string;
  category: PostCategory;
  title: string;
  description: string;
  className: string;
  subject: string;
  eventDate: string;
  publishDate: string;
  status: PostStatus;
  attachments: PostAttachmentRecord[];
  selectedGroupIds: string[];
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicWebsitePost {
  id: string;
  slug: string;
  category: PostCategory;
  title: string;
  description: string;
  className: string;
  subject: string;
  eventDate: string;
  publishDate: string;
  attachments: PostAttachmentRecord[];
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppShareHistoryRecord {
  id: string;
  postId: string;
  postSlug: string;
  postTitle: string;
  postCategory: PostCategory;
  groupId: string;
  groupName: string;
  groupCategory: WhatsAppGroupCategory;
  groupSubLabel: string;
  groupInviteLink?: string;
  groupJid?: string;
  status: WhatsAppShareStatus;
  sharedMessage: string;
  note: string;
  updatedBy: string;
  updatedAt: string;
}

export interface GalleryAlbumRecord {
  id: string;
  slug: string;
  title: string;
  description: string;
  eventDate: string;
  status: 'Draft' | 'Published';
  photos: PostAttachmentRecord[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebsiteHubOverview {
  totalPosts: number;
  publishedPosts: number;
  noticeCount: number;
  homeworkCount: number;
  examCount: number;
  holidayCount: number;
  galleryAlbums: number;
  publishedAlbums: number;
  totalGroups: number;
  activeGroups: number;
  pendingShares: number;
  sharedCount: number;
  failedCount: number;
}

export interface PublicWebsiteFeed {
  notices: PublicWebsitePost[];
  homework: PublicWebsitePost[];
  exams: PublicWebsitePost[];
  holidays: PublicWebsitePost[];
  announcements: PublicWebsitePost[];
  gallery: GalleryAlbumRecord[];
  totalPublished: number;
}

export interface WhatsAppGatewayStatus {
  configured: boolean;
  provider: 'webhook' | 'greenapi' | 'ultramsg' | 'evolution';
  webhookHost: string;
  mappedGroupsCount: number;
  totalActiveGroups: number;
}

export interface WhatsAppDispatchGroupResult {
  shareId: string;
  groupId: string;
  groupName: string;
  status: WhatsAppShareStatus;
  detail: string;
}
