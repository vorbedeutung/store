import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  login: "",
  name: "",
  _id: "",
  cart: [],
  favs: []
};

const profileSlice = createSlice({
  name: "profile",
  initialState,
  reducers: {
    setCart(state, action) {
      state.cart = action.payload.cart;
    },
    setFavs(state, action) {
      state.favs = action.payload;
    },
    setName: (state, action) => {
      state.name = action.payload;
    },
    setLoginState: (state, action) => {
      state.login = action.payload;
    },
    setRole: (state, action) => {
      state.role = action.payload;
    },
    setID: (state, action) => {
      state._id = action.payload;
    },
    clearItem: (state, action) => {
      state.cart = state.cart.filter(item => item._id !== action.payload._id);
    }
  }
});

export const { setCart, setFavs, setID, setRole, setName, setLoginState, clearItem } = profileSlice.actions;
export default profileSlice.reducer;