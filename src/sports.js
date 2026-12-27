// The sports on offer. `side` is how many players a side usually fields; it is the
// team size the "new tournament" form suggests. `score` is what the score counts.
export const SPORTS = {
  football: { name: 'Football', side: 5, score: 'goals' },
  cricket: { name: 'Cricket', side: 11, score: 'runs' },
  basketball: { name: 'Basketball', side: 5, score: 'points' },
  volleyball: { name: 'Volleyball', side: 6, score: 'sets' },
  badminton: { name: 'Badminton', side: 2, score: 'games' },
  tennis: { name: 'Tennis', side: 2, score: 'sets' },
  kabaddi: { name: 'Kabaddi', side: 7, score: 'points' },
  other: { name: 'Other', side: 1, score: 'points' },
};
export const FORMATS = {
  knockout: { name: 'Knockout', hint: 'Lose once and you are out. Winners move up the bracket to a final.' },
  league: { name: 'League', hint: 'Everyone plays everyone once. The top of the table wins.' },
};
