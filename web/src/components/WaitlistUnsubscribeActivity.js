'use client';
import {useEffect,useState} from 'react';

const format=new Intl.DateTimeFormat('en-ZA',{
  dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Johannesburg',
});

export default function WaitlistUnsubscribeActivity({refresh}) {
  const [activity,setActivity]=useState(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    setError('');
    async function load(){
      try{
        const response=await fetch('/api/admin/unsubscribes',{signal:controller.signal,cache:'no-store'});
        if(response.status===401){window.location.assign('/admin/login');return;}
        const data=await response.json();
        if(!response.ok)throw Error(data.error);
        setActivity(data);
      }catch(e){if(!controller.signal.aborted)setError(e.message||'Could not load unsubscribe activity.');}
    }
    load();
    return ()=>controller.abort();
  },[refresh]);
  return <section className="admin-chart-panel" aria-labelledby="unsubscribes-title">
    <h2 id="unsubscribes-title">Unsubscribes</h2>
    <p>See when someone leaves the waitlist. Their contact details are removed.</p>
    {error&&<p role="alert">{error}</p>}
    {!activity&&!error&&<p role="status">Loading unsubscribe activity…</p>}
    {activity&&<>
      <p><strong>{activity.today}</strong> today · <strong>{activity.total}</strong> recorded</p>
      {activity.recent.length
        ? <details><summary>Recent activity (South African time)</summary><ol>{activity.recent.map((time,index)=><li key={time+':'+index}><time dateTime={time}>{format.format(new Date(time))}</time></li>)}</ol></details>
        : <p>No unsubscribes have been recorded yet.</p>}
    </>}
  </section>;
}
