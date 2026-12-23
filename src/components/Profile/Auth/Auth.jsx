import styles from "./Auth.module.css";
import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import Cookies from "js-cookie";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight, faUser } from "@fortawesome/free-solid-svg-icons";

import { setName, setRole, setLoginState, setCart, setFavs, setID } from "../../../store/ProfileSlice";
import { setUsers } from "./../../../store/UsersSlice";
import { setOrders } from "../../../store/OrdersSlice";

export default function Auth() {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [errorText, setErrorText] = useState("");
  const dispatch = useDispatch();
  const user = useSelector((state) => state.profile);
  const navigate = useNavigate();

  async function authAttempt(event, loginValue, passwordValue) {
    event.preventDefault();
    fetch("http://localhost:3001/auth", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ login: loginValue, password: passwordValue }),
    })
      .then((res) => {
        if (res.status === 401) {
          throw new Error("Пароль и/или логин введен(ы) неверно");
        } else if (res.status === 403) {
          throw new Error("Аккаунт заблокирован");
        } else {
          return res;
        }
      })
      .then((res) => res.json())
      .then((res) => {
        setErrorText("");
        dispatch(setLoginState(res.login));
        dispatch(setName(res.name));
        dispatch(setCart({ cart: res.cart ? res.cart : [] }));
        dispatch(setRole(res.role));
        dispatch(setFavs(res.favs ? res.favs : []));
        dispatch(setID(res._id));
        navigate("/");
      })
      .catch((error) => {
        setErrorText(error.message);
      });
  }

  function logout() {
    dispatch(setName(""));
    dispatch(setLoginState(""));
    dispatch(setCart({ cart: [] }));
    dispatch(setRole(""));
    dispatch(setFavs([]));
    dispatch(setUsers([]));
    dispatch(setOrders([]));
    dispatch(setID(""));
    Cookies.remove("storeToken");
  }

  return (
    <div className={styles.page}>
      {!user.login ? (
        <form className={styles.card} onSubmit={(e) => authAttempt(e, login, password)}>
          <span className={styles.icon}>
            <FontAwesomeIcon icon={faUser} />
          </span>
          <p className={styles.eyebrow}>Личный кабинет</p>
          <h1 className={styles.header}>Вход в кабинет покупателя</h1>
          <p className={styles.lead}>Войдите, чтобы управлять корзиной, заказами и избранным.</p>

          <label className={styles.field} htmlFor="auth-login">
            <span>Логин</span>
            <input
              id="auth-login"
              className={styles.input}
              required
              name="login"
              autoComplete="username"
              value={login}
              onChange={(event) => setLogin(event.target.value)}
            />
          </label>

          <label className={styles.field} htmlFor="auth-password">
            <span>Пароль</span>
            <input
              id="auth-password"
              className={styles.input}
              required
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          {errorText && <p className={styles.error} role="alert">{errorText}</p>}

          <button type="submit" className={styles.button}>
            Войти
            <FontAwesomeIcon icon={faArrowRight} />
          </button>
          <Link className={styles.secondaryLink} to="/registration">
            Впервые на нашем сайте? Зарегистрируйтесь
          </Link>
        </form>
      ) : (
        <div className={styles.card}>
          <span className={styles.icon}>
            <FontAwesomeIcon icon={faUser} />
          </span>
          <p className={styles.eyebrow}>Личный кабинет</p>
          <h1 className={styles.header}>Здравствуйте, {user.name}!</h1>
          <p className={styles.lead}>Вы вошли в аккаунт. Можно продолжить покупки или проверить заказы.</p>
          <div className={styles.profileActions}>
            <Link className={styles.button} to="/catalogue">
              Перейти в каталог
              <FontAwesomeIcon icon={faArrowRight} />
            </Link>
            <button type="button" className={styles.logoutButton} onClick={logout}>
              Выйти
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
