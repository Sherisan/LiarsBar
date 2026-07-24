namespace LiarsBar.Api.Game;

// The Liar's Deck: 6 Aces, 6 Kings, 6 Queens, and 2 Jokers (20 cards),
// matching the original Liar's Bar deck. Jokers are wild.
public static class Cards
{
    public static readonly string[] Ranks = { "Ace", "King", "Queen" };
    public const string Joker = "Joker";

    public static List<string> BuildDeck()
    {
        var deck = new List<string>(20);
        foreach (var rank in Ranks)
            for (var i = 0; i < 6; i++) deck.Add(rank);
        deck.Add(Joker);
        deck.Add(Joker);
        return deck;
    }

    // A card satisfies the table rank if it IS that rank or it is a Joker (wild).
    public static bool Satisfies(string card, string tableRank) => card == tableRank || card == Joker;
}
