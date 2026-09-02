import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  items: []
};

const catalogueSlice = createSlice({
  name: "cart",
  initialState,
  reducers: {
    addToCatalogue: (state, action) => {
      state.items.unshift(action.payload);
    },
    setCatalogue: (state, action) => {
      state.items = action.payload;
    },
    deleteFromCatalogue: (state, action) => {
      state.items = state.items.filter(item => item._id !== action.payload);
    }
  }
});

export const { setCatalogue, addToCatalogue, deleteFromCatalogue } = catalogueSlice.actions;
export default catalogueSlice.reducer;
