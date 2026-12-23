import styles from "./Users.module.css";
import User from "./User/User";

import { useSelector, useDispatch } from "react-redux";
import { useEffect } from "react";
import { setUsers } from "./../../store/UsersSlice";
import { getUsers as getUsersAPI } from "./../../APIHandlers/UsersAPI";
import { useNavigate } from "react-router-dom";

export default function Users() {
  const users = useSelector((state) => state.users.usersList);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  useEffect(() => {
    async function getSetUsers() {
      const loadedUsers = await getUsersAPI(navigate);
      if (loadedUsers !== null) {
        dispatch(setUsers(loadedUsers));
      }
    }
    getSetUsers();
  }, [dispatch, navigate]);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <p className={styles.eyebrow}>Администрирование</p>
        <h1 className={styles.title}>Пользователи системы</h1>
        <p className={styles.subtitle}>Всего пользователей: <strong>{users.length}</strong></p>
      </div>
      <div className={styles.list}>
        {users.map((item) => <User key={item._id} user={item} />)}
      </div>
    </div>
  );
}
