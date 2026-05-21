// =====================================================
// Firebase 설정
// -----------------------------------------------------
// 1. https://console.firebase.google.com/ 접속
// 2. 새 프로젝트 생성
// 3. 왼쪽 메뉴 → Realtime Database → 데이터베이스 만들기
//    (테스트 모드로 시작)
// 4. 프로젝트 설정(톱니바퀴) → 내 앱 → 웹(</>)앱 추가
// 5. 아래 firebaseConfig 객체를 복사한 값으로 교체
// =====================================================

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getDatabase }   from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';

const firebaseConfig = {
  apiKey: "AIzaSyDcbBtH5t4ySP6OfrfzwxJ_Aj48I_EaO9I",
  authDomain: "sayhey-58ef4.firebaseapp.com",
  databaseURL: "https://sayhey-58ef4-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "sayhey-58ef4",
  storageBucket: "sayhey-58ef4.firebasestorage.app",
  messagingSenderId: "967581776071",
  appId: "1:967581776071:web:3ab359ddf7e23a5e2126e2"
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
