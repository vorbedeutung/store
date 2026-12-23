import styles from "./User.module.css";
import userImg from "./Sample_User_Icon.png";

import {
  setUserBlocked as setUserBlockedAPI,
  setUserRole as setUserRoleAPI,
} from "../../../APIHandlers/UsersAPI";
import { useDispatch, useSelector } from "react-redux";
import { setUsers } from "../../../store/UsersSlice";
import { useState } from "react";

export default function User({ user }) {
  const dispatch = useDispatch();

  const profile = useSelector((state) => state.profile);
  const [role, setRole] = useState(user.role);

  async function setUserBlocked(userID, toBlock) {
    const users = await setUserBlockedAPI(userID, toBlock);
    dispatch(setUsers(users));
  }
  async function changeRole(userID, parRole) {
    setRole(parRole);
    const users = await setUserRoleAPI(userID, parRole);
    dispatch(setUsers(users));
  }

  const isSelf = user.login === profile.login;

  return (
    <article className={styles.wrapper}>
      <div className={styles.info}>
        <img className={styles.avatar} src={userImg} alt="" />
        <div className={styles.details}>
          <p className={styles.name}>{user.name}</p>
          <p className={styles.login}>{user.login}</p>
          <p className={styles.role}>
            <span className={styles.roleLabel}>Роль</span>
            {isSelf ? (
              <span className={styles.selfRole}>admin</span>
            ) : (
              <select
                value={role}
                onChange={(e) => changeRole(user._id, e.target.value)}
                className={styles.select}
                aria-label={`Роль пользователя ${user.name}`}
              >
                <option value="admin">admin</option>
                <option value="moder">moder</option>
                <option value="user">user</option>
              </select>
            )}
          </p>
          {user.isBlocked && <p className={styles.blocked}>Заблокирован</p>}
        </div>
      </div>
      <div className={styles.control}>
        {!isSelf && (
          <button
            type="button"
            onClick={() => setUserBlocked(user._id, !user.isBlocked)}
            className={user.isBlocked ? `${styles.button} ${styles.unblock}` : styles.button}
          >
            {user.isBlocked ? "Разблокировать" : "Заблокировать"}
          </button>
        )}
      </div>
    </article>
  );
}
