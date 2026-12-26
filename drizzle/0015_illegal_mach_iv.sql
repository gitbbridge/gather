CREATE TABLE `catalogue_products` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_id` text NOT NULL,
	`sku` text NOT NULL,
	`body` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`available` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "catalogue_available_nonnegative" CHECK("catalogue_products"."available" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `catalogue_supplier_sku` ON `catalogue_products` (`supplier_id`,`sku`);--> statement-breakpoint
CREATE TABLE `catalogue_revisions` (
	`product_id` text NOT NULL,
	`revision` integer NOT NULL,
	`body` text NOT NULL,
	`actor_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`product_id`, `revision`),
	FOREIGN KEY (`product_id`) REFERENCES `catalogue_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `supplier_applications` (
	`id` text PRIMARY KEY NOT NULL,
	`submission_key` text NOT NULL,
	`token_hash` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_applications_submission_key_unique` ON `supplier_applications` (`submission_key`);--> statement-breakpoint
CREATE TABLE `supplier_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_id` text,
	`application_key` text,
	`token_hash` text,
	`path` text NOT NULL,
	`name` text NOT NULL,
	`mime` text NOT NULL,
	`purpose` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_assets_path_unique` ON `supplier_assets` (`path`);--> statement-breakpoint
CREATE TABLE `supplier_auction_links` (
	`reservation_id` text NOT NULL,
	`item_id` text NOT NULL,
	`auction_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`reservation_id`, `item_id`),
	FOREIGN KEY (`reservation_id`) REFERENCES `supplier_reservations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_auction_links_item_id_unique` ON `supplier_auction_links` (`item_id`);--> statement-breakpoint
CREATE TABLE `supplier_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_id` text,
	`record_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`detail` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `supplier_audit_record` ON `supplier_audit` (`record_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `supplier_collections` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_id` text NOT NULL,
	`body` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `supplier_invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_id` text NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`accepted_at` integer,
	`revoked_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `supplier_members` (
	`supplier_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`revoked_at` integer,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`supplier_id`, `user_id`),
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `supplier_member_user` ON `supplier_members` (`user_id`);--> statement-breakpoint
CREATE TABLE `supplier_notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`record_id` text NOT NULL,
	`recipient` text NOT NULL,
	`subject` text NOT NULL,
	`path` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`sent_at` integer
);
--> statement-breakpoint
CREATE TABLE `supplier_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`settlement_id` text NOT NULL,
	`method` text NOT NULL,
	`status` text NOT NULL,
	`reference` text NOT NULL,
	`stripe_account_id` text,
	`session_id` text,
	`payment_intent_id` text,
	`refund_cents` integer DEFAULT 0 NOT NULL,
	`fee_cents` integer,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`settlement_id`) REFERENCES `supplier_settlements`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_payments_session_id_unique` ON `supplier_payments` (`session_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_payments_payment_intent_id_unique` ON `supplier_payments` (`payment_intent_id`);--> statement-breakpoint
CREATE TABLE `supplier_pricing_access` (
	`supplier_id` text NOT NULL,
	`nonprofit_id` text NOT NULL,
	`requested_at` integer NOT NULL,
	`status` text DEFAULT 'requested' NOT NULL,
	`reason` text NOT NULL,
	`reviewed_by` text,
	`reviewed_at` integer,
	PRIMARY KEY(`supplier_id`, `nonprofit_id`),
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `supplier_reservations` (
	`id` text PRIMARY KEY NOT NULL,
	`request_key` text NOT NULL,
	`supplier_id` text NOT NULL,
	`product_id` text NOT NULL,
	`nonprofit_id` text NOT NULL,
	`auction_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`status` text DEFAULT 'requested' NOT NULL,
	`details` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `catalogue_products`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "supplier_quantity_positive" CHECK("supplier_reservations"."quantity" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_reservations_request_key_unique` ON `supplier_reservations` (`request_key`);--> statement-breakpoint
CREATE INDEX `supplier_reservations_scope` ON `supplier_reservations` (`supplier_id`,`nonprofit_id`);--> statement-breakpoint
CREATE TABLE `supplier_settlements` (
	`id` text PRIMARY KEY NOT NULL,
	`reservation_id` text NOT NULL,
	`supplier_id` text NOT NULL,
	`nonprofit_id` text NOT NULL,
	`body` text NOT NULL,
	`total_cents` integer NOT NULL,
	`status` text DEFAULT 'due' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`reservation_id`) REFERENCES `supplier_reservations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_settlements_reservation_id_unique` ON `supplier_settlements` (`reservation_id`);--> statement-breakpoint
CREATE TABLE `supplier_terms` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_id` text NOT NULL,
	`body` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`profile` text NOT NULL,
	`application_id` text,
	`stripe_account_id` text,
	`electronic_approved` integer DEFAULT 0 NOT NULL,
	`electronic_approval_reference` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `suppliers_slug_unique` ON `suppliers` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `suppliers_application_id_unique` ON `suppliers` (`application_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `suppliers_stripe_account_id_unique` ON `suppliers` (`stripe_account_id`);
--> statement-breakpoint
CREATE TRIGGER supplier_reservation_confirm_guard
BEFORE UPDATE OF status ON supplier_reservations
WHEN NEW.status='reserved' AND OLD.status='requested'
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM catalogue_products WHERE id=NEW.product_id AND supplier_id=NEW.supplier_id
      AND available>=NEW.quantity
  ) THEN RAISE(ABORT, 'Insufficient available supplier inventory') END;
END;
--> statement-breakpoint
CREATE TRIGGER supplier_reservation_confirm_stock
AFTER UPDATE OF status ON supplier_reservations
WHEN NEW.status='reserved' AND OLD.status='requested'
BEGIN
  UPDATE catalogue_products SET available=available-NEW.quantity,revision=revision+1,updated_at=NEW.updated_at WHERE id=NEW.product_id;
END;
--> statement-breakpoint
CREATE TRIGGER supplier_reservation_release_stock
AFTER UPDATE OF status ON supplier_reservations
WHEN NEW.status='cancelled' AND OLD.status='reserved'
BEGIN
  UPDATE catalogue_products SET available=available+OLD.quantity,revision=revision+1,updated_at=NEW.updated_at WHERE id=NEW.product_id;
END;
--> statement-breakpoint
CREATE TRIGGER supplier_reservation_restock
AFTER UPDATE OF status ON supplier_reservations
WHEN NEW.status='closed' AND OLD.status<>'closed'
BEGIN
  SELECT CASE WHEN COALESCE(json_extract(NEW.details,'$.restockQuantity'),0)<0
    OR COALESCE(json_extract(NEW.details,'$.restockQuantity'),0)>NEW.quantity
    THEN RAISE(ABORT,'Invalid inspected return quantity') END;
  UPDATE catalogue_products SET available=available+COALESCE(json_extract(NEW.details,'$.restockQuantity'),0),revision=revision+1,updated_at=NEW.updated_at WHERE id=NEW.product_id;
END;
--> statement-breakpoint
CREATE TRIGGER catalogue_revision_created
AFTER INSERT ON catalogue_products
BEGIN
  INSERT INTO catalogue_revisions (product_id,revision,body,actor_id,created_at)
    VALUES (NEW.id,NEW.revision,NEW.body,'catalogue',NEW.updated_at);
END;
--> statement-breakpoint
CREATE TRIGGER catalogue_revision_updated
AFTER UPDATE OF revision ON catalogue_products
BEGIN
  INSERT INTO catalogue_revisions (product_id,revision,body,actor_id,created_at)
    VALUES (NEW.id,NEW.revision,NEW.body,'catalogue',NEW.updated_at);
END;
--> statement-breakpoint
CREATE UNIQUE INDEX supplier_one_active_payment ON supplier_payments(settlement_id)
WHERE status IN ('creating','pending','mailed','received','paid');

--> statement-breakpoint
CREATE TRIGGER supplier_accepted_snapshot_immutable
BEFORE UPDATE OF details ON supplier_reservations
WHEN json_extract(NEW.details,'$.accepted') IS NOT json_extract(OLD.details,'$.accepted')
BEGIN
  SELECT RAISE(ABORT,'Accepted supplier snapshot is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER supplier_payment_insert_guard
BEFORE INSERT ON supplier_payments
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM supplier_settlements WHERE id=NEW.settlement_id
      AND status IN ('due','overdue','payment_pending') AND total_cents>0
      AND EXISTS (SELECT 1 FROM json_each(body,'$.terms.paymentMethods') WHERE value=NEW.method)
  ) THEN RAISE(ABORT,'Settlement does not permit this payment') END;
END;
--> statement-breakpoint
CREATE TRIGGER supplier_audit_immutable_update BEFORE UPDATE ON supplier_audit
BEGIN SELECT RAISE(ABORT,'Supplier audit history is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_audit_immutable_delete BEFORE DELETE ON supplier_audit
BEGIN SELECT RAISE(ABORT,'Supplier audit history is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_terms_immutable_update BEFORE UPDATE ON supplier_terms
BEGIN SELECT RAISE(ABORT,'Accepted terms versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_terms_immutable_delete BEFORE DELETE ON supplier_terms
BEGIN SELECT RAISE(ABORT,'Accepted terms versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER catalogue_revision_immutable_update BEFORE UPDATE ON catalogue_revisions
BEGIN SELECT RAISE(ABORT,'Catalogue revision history is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER catalogue_revision_immutable_delete BEFORE DELETE ON catalogue_revisions
BEGIN SELECT RAISE(ABORT,'Catalogue revision history is immutable'); END;
