import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router-dom";

import { store } from "./store/store";
import App from "./App";

test("renders the store header", () => {
  render(
    <Provider store={store}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </Provider>
  );

  const storeLogos = screen.getAllByText("Store");
  expect(storeLogos.length).toBeGreaterThan(0);
});

