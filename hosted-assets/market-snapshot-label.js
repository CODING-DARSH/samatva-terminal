const indiaTime=new Intl.DateTimeFormat('en-IN',{
 timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'
});

export function snapshotLabel(at,now=Date.now()){
 if(!Number.isFinite(at)||at<=0||at>now)return 'Exchange snapshot · Timestamp unavailable';
 const label=now-at<180000?'Recent exchange snapshot':'Last reported exchange snapshot';
 return label+' · '+indiaTime.format(at)+' IST';
}
