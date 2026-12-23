import styles from "./Registration.module.css";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

export default function Registration() {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [errorText, setErrorText] = useState("");
  const [name, setName] = useState("");

  const navigate = useNavigate();

  function registrate(event, loginValue, passwordValue) {
    event.preventDefault();

    fetch("http://localhost:3001/registration", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ login: loginValue, password: passwordValue, name }),
    })
      .then((res) => {
        if (res.status === 401) {
          throw new Error("Введённый логин уже занят");
        } else if (res.status === 201) {
          navigate("/auth");
        } else {
          return res;
        }
      })
      .catch((error) => {
        setErrorText(error.message);
      });
  }

  return (
    <div className={styles.page}>
      <form className={styles.card} onSubmit={(e) => registrate(e, login, password)}>
        <p className={styles.eyebrow}>Новый клиент</p>
        <h1 className={styles.header}>Регистрация</h1>
        <p className={styles.lead}>Создайте аккаунт, чтобы оформлять заказы и сохранять избранное.</p>

        <label className={styles.field} htmlFor="registration-login">
          <span>Логин</span>
          <input
            id="registration-login"
            className={styles.input}
            required
            name="login"
            autoComplete="username"
            value={login}
            onChange={(event) => setLogin(event.target.value)}
          />
        </label>

        <label className={styles.field} htmlFor="registration-name">
          <span>ФИО</span>
          <input
            id="registration-name"
            className={styles.input}
            required
            name="name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <label className={styles.field} htmlFor="registration-password">
          <span>Пароль</span>
          <input
            id="registration-password"
            className={styles.input}
            required
            type="password"
            name="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>

        {errorText && <p className={styles.error} role="alert">{errorText}</p>}

        <button type="submit" className={styles.button}>
          Зарегистрироваться
        </button>
        <Link className={styles.secondaryLink} to="/auth">
          Уже есть аккаунт? Войти
        </Link>
      </form>
    </div>
  );
}
