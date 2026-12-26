# Shopping List Application Detailed Design Document

## Requirements & Use Cases
*   **Real-time Synchronization:** Multiple users can view and edit the same list simultaneously; changes reflect instantly.
*   **List Management:** Create, delete, and rename multiple shopping lists (e.g., "Weekly Groceries", "Hardware Store").
*   **Item CRUD Operations:**
    *   **Create:** Add new items to a list via text input or voice commands. Use autocomplete based on history.
    *   **Read:** View all active items in a list.
    *   **Update:** Modify item name, quantity, or attach an image.
    *   **Delete:** Remove an item from the list.
*   **Status Toggling:** Mark an item as "bought" (V mark). Once marked, the item is removed from the active view but stored in the historical data.
*   **Voice Control:** Enable an AI agent to read back items, add items, or remove items from the list via an MCP integration.
*   **UI/UX:** Hebrew interface with RTL layout. Support full-size image viewing for items.

## Architecture
*   **Frontend:** Web application built with Vue.js, responsive for mobile and desktop, installable, and usable offline.
*   **Backend:** Supabase platform. Chosen over Firebase because Firebase's free plan no longer includes image storage.
*   **Database:** Postgres with Supabase Realtime for synchronization. Edits made offline are queued on the device and sent later.
*   **Authentication:** Supabase Auth for secure user sign-in and authorization.
*   **Agent Interaction:** MCP Server (Supabase Edge Function) acting as a bridge between the AI agent and the database. Agents sign in through OAuth as a specific user.
*   **Hosting:** GitHub Pages.

Setup and deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Data Model & Database Schema

Defined in [supabase/migrations](supabase/migrations).

*   `households`: A home that shares lists.
*   `household_members`: Links each user to one household.
*   `household_invites`: Invite links, valid for a week.
*   `lists`: Shopping lists of a household.
*   `items`: Items of a list: `name`, `quantity`, `checked` (true if bought), `image_path`, `updated_at`.
*   `product_history`: Every product a household ever added, for the suggestion engine. Kept per household, so households do not see each other's products.

## UX/UI Workflows

### Main Screen (Active List)
1.  **Display:** Shows items with `checked: false` in a vertical list.
2.  **Action:** Clicking the checkbox sets `checked: true`, which immediately removes the item from the active view.
3.  **Visuals:** Item name and quantity are clear. An image icon is shown if an image is attached; clicking it expands the image to full-screen.

### Add Product Flow
1.  **Input:** A text field for adding a new product.
2.  **Suggestion Engine:** As the user types, a dropdown appears showing matching products from `product_history`.
3.  **Submission:** The user can select a suggested product or type a new name.
4.  **Action:** The item is created with `checked: false` and added to the selected list.

## Security & Permissions (Row Level Security)
*   Users must be authenticated.
*   A user can only read/write data of their own household.
*   Anyone within the household can create a list or add members.
