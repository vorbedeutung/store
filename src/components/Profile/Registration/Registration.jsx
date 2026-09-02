import styles from "./Registration.module.css";
import {useState} from "react";

import {useNavigate} from "react-router-dom";

export default function Registration() {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [errorText, setErrorText] = useState("");
  const [name, setName] = useState("");
    
  const navigate = useNavigate();

  function registrate(event, login, password) {
    event.preventDefault();
        
    fetch("http://localhost:3001/registration", {
      "method": "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ login, password, name})
    })
      .then(res => {
        if (res.status === 401) {
          throw new Error("Введённый логин уже занят");
        } else if (res.status === 201) {
          navigate("/auth");
        } else {
          return res;
        }
      })
      .catch(error => {
        setErrorText(error.message);
      });
  }
 
  return (
    <div className={styles.container}>
      <form onSubmit={(e) => registrate(e, login, password)}>
        <p className={styles.header}>
                Регистрация клиента
        </p>

        <p className={styles.title}>
                        Логин
        </p>
        <input className={styles.input} required name="login" value={login} onChange={event => setLogin(event.target.value)}  />
        <p className={styles.title}>
                        ФИО
        </p>
        <input className={styles.input} required name="name" value={name} onChange={event => setName(event.target.value)}  />
        <p className={styles.title}>
                        Пароль
        </p>
        <input className={styles.input} required type="password" name="password" value={password} onChange={event => setPassword(event.target.value)} />
        <p className={styles.error}>{errorText}</p>
        <button type="submit" className={styles.button}>
                        Зарегистрироваться
        </button>
               
      </form>
    </div>
  );
}

