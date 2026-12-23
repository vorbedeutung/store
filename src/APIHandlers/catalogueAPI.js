import {customFetch} from "./Utils";

export async function getCatalogue() {
  const result = await customFetch("catalogue");
    
  return result;
}

export async function getRecommendations(limit = 8) {
  const result = await customFetch(`recommendations?limit=${limit}`);
  return result;
}

export async function getPopular(limit = 8) {
  const result = await customFetch(`popular?limit=${limit}`);
  return result;
}

export async function getSimilar(id, limit = 4) {
  const result = await customFetch(
    `catalogue/${encodeURIComponent(id)}/similar?limit=${limit}`
  );
  return result;
}

export async function getItem(id) {
  const result = await customFetch(`catalogue/${id}`);
  return result;
}

export async function updateCatalogue(editedItem, navigate) {
  return await customFetch("catalogue",
    "PUT",
    {item: editedItem},
    navigate
  );
}
export async function generateReport(dateRange = null) {
  let params = "";
  if (dateRange) {
    params = new URLSearchParams({
      startDate: dateRange.startDate,
      endDate: dateRange.endDate
    });
  }

  return await customFetch(`report?${params.toString()}`, "GET");
}

export async function addToCatalogue(newItem, navigate) {
  return await customFetch("catalogue",
    "POST",
    {
      item: newItem
    },
    navigate
  );
}

export async function addReview(itemId, text, rating, navigate) {
  return await customFetch(`catalogue/${itemId}/reviews`,
    "POST",
    {
      text: text,
      rating: rating,
    },
    navigate
  );
}
export async function deleteFromCatalogue(itemID, navigate) {
  return await customFetch("catalogue",
    "DELETE",
    {
      _id: itemID
    },
    navigate
  );
}

