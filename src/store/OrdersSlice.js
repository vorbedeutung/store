import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  items: []
};

const OrdersSlice = createSlice({
  name: "orders",
  initialState,
  reducers: {
    setOrders: (state, action) => {
      state.items = action.payload;
    }
  }
});

export const { setOrders } = OrdersSlice.actions;
export default OrdersSlice.reducer;
