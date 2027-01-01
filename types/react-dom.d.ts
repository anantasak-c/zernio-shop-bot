// โปรเจกต์นี้ใช้จาก react-dom แค่ตัวเดียว จึงไม่ลง @types/react-dom เพิ่ม
declare module 'react-dom' {
  export function useFormStatus(): { pending: boolean }
}
