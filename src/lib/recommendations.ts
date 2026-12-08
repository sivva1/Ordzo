import { CartItem, MenuItem, Order } from '../types';

export interface FoodRecommendation {
  item: MenuItem;
  reason: string;
}

/**
 * Real deterministic recommendation engine combining:
 * 1. Restaurant-configured dish pairings (`recommendedItemIds`)
 * 2. Historical co-occurrence across placed orders
 * 3. Popular dish order volume (`orderCount`)
 */
export function computeMenuRecommendations(
  menuItems: MenuItem[],
  cartItems: CartItem[],
  historicalOrders: Order[] = [],
  maxResults = 4
): FoodRecommendation[] {
  const availableMap = new Map<string, MenuItem>();
  for (const m of menuItems) {
    if (m.isAvailable) {
      availableMap.set(m.id, m);
    }
  }

  const inCartIds = new Set(cartItems.map((c) => c.menuItemId));
  const picked = new Map<string, FoodRecommendation>();

  // 1. Restaurant-configured direct pairings from items in cart
  for (const cartItem of cartItems) {
    const source = menuItems.find((m) => m.id === cartItem.menuItemId);
    if (!source?.recommendedItemIds) continue;
    for (const targetId of source.recommendedItemIds) {
      if (inCartIds.has(targetId) || picked.has(targetId)) continue;
      const candidate = availableMap.get(targetId);
      if (candidate) {
        picked.set(targetId, {
          item: candidate,
          reason: `Pairs with ${source.name}`,
        });
      }
    }
  }

  // 2. Co-occurrence from real historical orders
  if (cartItems.length > 0 && historicalOrders.length > 0) {
    const coCounts = new Map<string, number>();
    for (const order of historicalOrders) {
      if (order.status === 'rejected') continue;
      const orderIds = new Set(order.items.map((i) => i.menuItemId));
      const sharesCartItem = cartItems.some((c) => orderIds.has(c.menuItemId));
      if (!sharesCartItem) continue;
      for (const line of order.items) {
        if (!inCartIds.has(line.menuItemId) && availableMap.has(line.menuItemId)) {
          coCounts.set(line.menuItemId, (coCounts.get(line.menuItemId) || 0) + line.quantity);
        }
      }
    }

    const sortedCo = Array.from(coCounts.entries()).sort((a, b) => b[1] - a[1]);
    for (const [itemId] of sortedCo) {
      if (picked.size >= maxResults) break;
      if (!picked.has(itemId)) {
        const candidate = availableMap.get(itemId);
        if (candidate) {
          picked.set(itemId, {
            item: candidate,
            reason: 'Frequently ordered together',
          });
        }
      }
    }
  }

  // 3. Fallback to popular items by real orderCount
  if (picked.size < maxResults) {
    const byPopularity = Array.from(availableMap.values())
      .filter((m) => !inCartIds.has(m.id) && !picked.has(m.id))
      .sort((a, b) => (b.orderCount || 0) - (a.orderCount || 0));

    for (const candidate of byPopularity) {
      if (picked.size >= maxResults) break;
      picked.set(candidate.id, {
        item: candidate,
        reason: candidate.orderCount > 0 ? 'Guest favourite' : 'Kitchen pick',
      });
    }
  }

  return Array.from(picked.values()).slice(0, maxResults);
}
