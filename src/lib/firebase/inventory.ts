import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type Timestamp,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import {
  normalizeInventoryFields,
  parseStoredStatus,
  statusFromQuantity,
  type InventoryItem,
  type InventoryItemInput,
  type ItemStatus,
} from "@/types/inventory";

export type { InventoryItem, InventoryItemInput, ItemStatus };

/** users/{userId}/inventory/{itemId} */
function inventoryCollection(uid: string) {
  return collection(getFirebaseDb(), "users", uid, "inventory");
}

function inventoryDoc(uid: string, itemId: string) {
  return doc(getFirebaseDb(), "users", uid, "inventory", itemId);
}

function toIso(value: unknown) {
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof value.toDate === "function"
  ) {
    return (value as Timestamp).toDate().toISOString();
  }

  return null;
}

function mapItem(id: string, data: Record<string, unknown>): InventoryItem {
  const quantity = typeof data.quantity === "number" ? Math.max(0, data.quantity) : 0;

  return {
    id,
    name: typeof data.name === "string" ? data.name : "",
    quantity,
    category: typeof data.category === "string" ? data.category : "",
    status: parseStoredStatus(data.status, quantity),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

/** Fetch only the authenticated user's inventory, newest first. */
export async function listInventoryItems(uid: string): Promise<InventoryItem[]> {
  const itemsQuery = query(inventoryCollection(uid), orderBy("createdAt", "desc"));
  const snapshot = await getDocs(itemsQuery);
  return snapshot.docs.map((entry) => mapItem(entry.id, entry.data()));
}

/** Create an inventory item under users/{uid}/inventory. */
export async function createInventoryItem(
  uid: string,
  input: InventoryItemInput,
): Promise<void> {
  const payload = normalizeInventoryFields(input);

  await addDoc(inventoryCollection(uid), {
    name: payload.name,
    quantity: payload.quantity,
    category: payload.category,
    status: payload.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

/** Replace editable fields on an inventory item. Keeps original createdAt. */
export async function updateInventoryItem(
  uid: string,
  itemId: string,
  input: InventoryItemInput,
): Promise<void> {
  const payload = normalizeInventoryFields(input);

  await updateDoc(inventoryDoc(uid, itemId), {
    name: payload.name,
    quantity: payload.quantity,
    category: payload.category,
    status: payload.status,
    updatedAt: serverTimestamp(),
  });
}

/** Update quantity only. Negative values are clamped to 0. Status follows quantity. */
export async function updateInventoryQuantity(
  uid: string,
  itemId: string,
  quantity: number,
): Promise<void> {
  const nextQuantity = Math.max(0, Math.trunc(quantity));

  await updateDoc(inventoryDoc(uid, itemId), {
    quantity: nextQuantity,
    status: statusFromQuantity(nextQuantity),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Update status.
 * - Out of Stock => quantity becomes 0
 * - In Stock => quantity becomes at least 1
 */
export async function updateInventoryStatus(
  uid: string,
  itemId: string,
  status: ItemStatus,
  currentQuantity: number,
): Promise<void> {
  const nextQuantity =
    status === "Out of Stock" ? 0 : Math.max(1, Math.trunc(currentQuantity));

  await updateDoc(inventoryDoc(uid, itemId), {
    quantity: nextQuantity,
    status: statusFromQuantity(nextQuantity),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteInventoryItem(uid: string, itemId: string): Promise<void> {
  await deleteDoc(inventoryDoc(uid, itemId));
}
