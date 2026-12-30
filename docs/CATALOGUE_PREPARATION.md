# Catalogue preparation

Under **Manage items**, organizers can expand **Import items from CSV**, download the template, select a CSV and review every row before selecting **Import drafts**. No row is automatically published. Existing item creation, editing, duplication, bidder previews and bulk publication remain available.

The nine required columns are `title,description,donor,category,value,start,increment,buyNow,image`. Column order may vary; extra/duplicate columns are rejected, including confidential supplier prices. Money uses dollars with at most two decimal places; use `0` for no Buy Now. Category must match one of the template-supported auction categories. Images accept HTTPS URLs. The item editor also accepts direct JPEG, PNG or WebP uploads up to 8 MB through the existing authenticated auction-image storage endpoint. Wait for the preview, then save the item. This requires the existing auction-image storage migration.

CSV supports quoted commas, escaped quotes, multiline fields, UTF-8 BOM and Windows newlines. Files are limited to 250 KB and 200 rows, and the parsed payload must fit the auction API request limit. Split larger files into smaller imports. The auction remains limited to 200 items total. Validation is repeated on the server, and the existing version-checked auction update saves the batch together. The import request key is reused if the user retries the same selected file.

Imports create independent custom donation drafts. Supplier and Give Holidays inventory must continue through their own catalogue/reservation processes. Importing a photo or description does not establish inventory rights or commercial approval.

**Catalogue review** flags missing descriptions, donor names, images and values across the current event. Selecting a flagged title opens its editor. These are reminders, not a claim that an item is approved or ready for publication.

Validation: `node --experimental-strip-types --test tests/catalogue.test.mts tests/auction.test.mts`.

AI idea for the deferred pass: explain missing information and draft descriptions using organizer-supplied facts. Keep values, restrictions, supplier terms and publication under explicit organizer review. Live AI testing remains in `TO_DO_LATER.md`.

Select **Catalog order**, clear search and select **All statuses** to use **Move up** and **Move down**. The server requires a complete, unique permutation of current item IDs and preserves every item object, including bids and supplier links. A changed set of items requires a refresh.
