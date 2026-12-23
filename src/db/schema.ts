import { relations } from 'drizzle-orm';
import {
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface StoredPhotoMeta {
  id: string;
  mediaId: string;
  url?: string;
  caption?: string;
  stage?: 'before' | 'after' | 'reopen';
  uploadedAt?: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  lastDevice: text('last_device'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const observations = pgTable('observations', {
  id: text('id').primaryKey(),
  ownerUid: text('owner_uid')
    .notNull()
    .references(() => users.uid),
  serialNumber: text('serial_number').notNull(),
  disciplineId: text('discipline_id').notNull(),
  subDiscipline: text('sub_discipline'),
  targetModule: text('target_module').notNull().default('snaglist'),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  locationZone: text('location_zone').notNull().default('Piazza'),
  drawingReference: text('drawing_reference'),
  pinX: doublePrecision('pin_x').notNull().default(50),
  pinY: doublePrecision('pin_y').notNull().default(50),
  status: text('status').notNull().default('open'),
  priority: text('priority').notNull().default('medium'),
  contractor: text('contractor'),
  inspectorName: text('inspector_name'),
  sourceDevice: text('source_device').notNull().default('web'),
  photosMeta: jsonb('photos_meta').$type<StoredPhotoMeta[]>().notNull().default([]),
  pinShape: jsonb('pin_shape').$type<Record<string, unknown> | null>(),
  extraShapes: jsonb('extra_shapes').$type<Array<Record<string, unknown>> | null>(),
  closedAt: text('closed_at'),
  clientCreatedAt: text('client_created_at').notNull(),
  clientUpdatedAt: text('client_updated_at').notNull(),
  deletedAt: text('deleted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const dailyPhotos = pgTable('daily_photos', {
  id: text('id').primaryKey(),
  ownerUid: text('owner_uid')
    .notNull()
    .references(() => users.uid),
  date: text('date').notNull(),
  time: text('time').notNull().default('09:00'),
  zone: text('zone').notNull().default('Piazza'),
  disciplineId: text('discipline_id').notNull().default('arch'),
  subDiscipline: text('sub_discipline'),
  targetModule: text('target_module').notNull().default('snaglist'),
  caption: text('caption').notNull().default(''),
  source: text('source').notNull().default('site_camera'),
  mediaId: text('media_id').notNull(),
  linkedObservationId: text('linked_observation_id'),
  linkedSerialNumber: text('linked_serial_number'),
  keywords: jsonb('keywords').$type<string[]>().notNull().default([]),
  clientUpdatedAt: text('client_updated_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const mediaAssets = pgTable('media_assets', {
  id: text('id').primaryKey(),
  ownerUid: text('owner_uid')
    .notNull()
    .references(() => users.uid),
  mimeType: text('mime_type').notNull().default('image/jpeg'),
  fingerprint: text('fingerprint'),
  caption: text('caption'),
  dataUrl: text('data_url').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaceStates = pgTable('workspace_states', {
  ownerUid: text('owner_uid')
    .primaryKey()
    .references(() => users.uid),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  version: integer('version').notNull().default(1),
  sourceDevice: text('source_device').notNull().default('web'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const teamWorkspaces = pgTable('team_workspaces', {
  id: text('id').primaryKey(),
  ownerUid: text('owner_uid')
    .notNull()
    .references(() => users.uid),
  name: text('name').notNull(),
  joinCode: text('join_code').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const teamMembers = pgTable(
  'team_members',
  {
    id: serial('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => teamWorkspaces.id),
    uid: text('uid')
      .notNull()
      .references(() => users.uid),
    role: text('role').notNull().default('site_engineer'),
    displayName: text('display_name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('team_members_ws_uid_idx').on(table.workspaceId, table.uid)]
);

export const teamObservations = pgTable('team_observations', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => teamWorkspaces.id),
  authorUid: text('author_uid')
    .notNull()
    .references(() => users.uid),
  serialNumber: text('serial_number').notNull(),
  disciplineId: text('discipline_id').notNull(),
  subDiscipline: text('sub_discipline'),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  locationZone: text('location_zone').notNull().default('Piazza'),
  pinX: doublePrecision('pin_x').notNull().default(50),
  pinY: doublePrecision('pin_y').notNull().default(50),
  status: text('status').notNull().default('open'),
  priority: text('priority').notNull().default('medium'),
  contractor: text('contractor'),
  inspectorName: text('inspector_name'),
  closedAt: text('closed_at'),
  clientUpdatedAt: text('client_updated_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const whatsappInbox = pgTable('whatsapp_inbox', {
  id: text('id').primaryKey(),
  receivedAt: text('received_at').notNull(),
  consumedAt: text('consumed_at'),
  senderName: text('sender_name').notNull(),
  senderPhone: text('sender_phone').notNull(),
  rawText: text('raw_text').notNull().default(''),
  sourceMethod: text('source_method').notNull().default('webhook'),
  attachments: jsonb('attachments').$type<Array<Record<string, unknown>>>().notNull().default([]),
  aiSuggestion: jsonb('ai_suggestion').$type<Record<string, unknown> | null>(),
  payload: jsonb('payload').$type<Record<string, unknown> | null>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  observations: many(observations),
  dailyPhotos: many(dailyPhotos),
  mediaAssets: many(mediaAssets),
}));

export const observationsRelations = relations(observations, ({ one }) => ({
  owner: one(users, {
    fields: [observations.ownerUid],
    references: [users.uid],
  }),
}));

export const dailyPhotosRelations = relations(dailyPhotos, ({ one }) => ({
  owner: one(users, {
    fields: [dailyPhotos.ownerUid],
    references: [users.uid],
  }),
}));

export const mediaAssetsRelations = relations(mediaAssets, ({ one }) => ({
  owner: one(users, {
    fields: [mediaAssets.ownerUid],
    references: [users.uid],
  }),
}));

export const teamWorkspacesRelations = relations(teamWorkspaces, ({ many }) => ({
  members: many(teamMembers),
  observations: many(teamObservations),
}));

export const teamMembersRelations = relations(teamMembers, ({ one }) => ({
  workspace: one(teamWorkspaces, {
    fields: [teamMembers.workspaceId],
    references: [teamWorkspaces.id],
  }),
  user: one(users, {
    fields: [teamMembers.uid],
    references: [users.uid],
  }),
}));

export const teamObservationsRelations = relations(teamObservations, ({ one }) => ({
  workspace: one(teamWorkspaces, {
    fields: [teamObservations.workspaceId],
    references: [teamWorkspaces.id],
  }),
}));
