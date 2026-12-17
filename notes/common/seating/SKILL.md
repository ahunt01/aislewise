# Blockpolicy · group seating version 1

Use one current snapshot. Keep each booking in one uninterrupted span of its requested size, in a permitted row and a single section. An aisle request means at least one member must occupy an explicitly marked aisle seat. Never bridge two sections or reuse a seat. Held seats remain unavailable even when the rest of the row looks free.

Before promising seats, give a complete assignment and check every seat against that snapshot. If no assignment exists, return the smallest conflicting set of bookings and the possible spans for each. A hold exchange is a proposal. Only a new authorised snapshot can change the decision.

A receipt records what the query retrieved. It cannot certify the layout, the freshness of a revision or permission to change inventory.
